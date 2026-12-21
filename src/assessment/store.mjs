import {one} from '../commerce/db.mjs'

export async function initAssessments(db){
  await db.query(`CREATE TABLE IF NOT EXISTS assessment_jobs(
    oracle text NOT NULL,id integer NOT NULL,version integer NOT NULL DEFAULT 0,checks integer NOT NULL DEFAULT 0,
    subscribed bigint NOT NULL DEFAULT 0,checked timestamptz,source_height integer,
    snapshot text,pending jsonb,request_tx text,failures integer NOT NULL DEFAULT 0,
    due timestamptz NOT NULL DEFAULT now(), lease uuid,lease_end timestamptz,PRIMARY KEY(oracle,id));
    CREATE INDEX IF NOT EXISTS assessments_due ON assessment_jobs(oracle,due);
    CREATE UNIQUE INDEX IF NOT EXISTS assessment_sender ON assessment_jobs((true)) WHERE pending IS NOT NULL;
    CREATE TABLE IF NOT EXISTS assessment_results(
      oracle text NOT NULL,id integer NOT NULL,version integer NOT NULL,digest text NOT NULL,
      sealed text NOT NULL,tx text UNIQUE NOT NULL,block integer NOT NULL, PRIMARY KEY(oracle,id,version),
      FOREIGN KEY(oracle,id) REFERENCES assessment_jobs(oracle,id))`)
}
export async function claim(db,oracle,count,lease){
  // Request IDs are contiguous. An idempotent insert also covers missed event notifications.
  await db.query(`INSERT INTO assessment_jobs(oracle,id)
    SELECT $1,generate_series(n+1,least(n+64,$2::int)) FROM
    (SELECT coalesce(max(id),0) AS n FROM assessment_jobs WHERE oracle=$1) cursor_row
    ON CONFLICT DO NOTHING`,[oracle,count])
  return one(db,`UPDATE assessment_jobs SET lease=$2,lease_end=now()+interval '4 minutes'
    WHERE oracle=$1 AND id=(SELECT id FROM assessment_jobs
      WHERE oracle=$1 AND (lease_end IS NULL OR lease_end<now()) AND due<=now()
      ORDER BY (pending IS NOT NULL) DESC,due,id FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING *`,[oracle,lease])
}
export function release(db,row,seconds,error=false){
  return db.query(`UPDATE assessment_jobs SET lease=NULL,lease_end=NULL,
    failures=CASE WHEN $3 THEN failures+1 ELSE 0 END,
    due=now()+$4::int*interval '1 second' WHERE oracle=$1 AND lease=$2`,
    [row.oracle,row.lease,error,seconds])
}
export function finalize(db,row,job,block){
  return db.query(`WITH done AS (
    UPDATE assessment_jobs SET pending=NULL,version=version+1,snapshot=$4,checks=checks+1,checked=now(),
    subscribed=$5,source_height=$6,failures=0,lease=NULL,lease_end=NULL,due=now()+interval '25 seconds'
    WHERE oracle=$1 AND lease=$2 AND pending->>'tx'=$3 AND lease_end>now() AND version+1=$7
    RETURNING oracle,id,version)
    INSERT INTO assessment_results(oracle,id,version,digest,sealed,tx,block)
    SELECT oracle,id,version,$8,$9,$3,$10 FROM done`,
    [row.oracle,row.lease,job.tx,job.snapshot,job.until,job.args[3],job.args[1],job.args[2],job.proof,block])
}
