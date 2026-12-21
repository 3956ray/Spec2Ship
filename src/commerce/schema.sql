-- Amounts use integer millionths of the currency pinned to this schema. Keep the two immutable report blobs off all list queries.
CREATE TABLE IF NOT EXISTS tenants (
  org text PRIMARY KEY, payer text NOT NULL, daily_limit bigint NOT NULL CHECK (daily_limit > 0),
  invoice_limit bigint NOT NULL CHECK (invoice_limit > 0)
);
CREATE TABLE IF NOT EXISTS grants (
  id uuid PRIMARY KEY, org text NOT NULL REFERENCES tenants, role text NOT NULL CHECK(role IN ('buyer','finance','reader')),
  ceiling bigint NOT NULL CHECK (ceiling > 0), expires timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false,
  UNIQUE(org,id)
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY, grant_id uuid REFERENCES grants NOT NULL, kind text NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
  digest text PRIMARY KEY, trust jsonb NOT NULL, html bytea NOT NULL, pdf bytea NOT NULL,
  expires timestamptz NOT NULL, blocked boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS catalog (
  org text REFERENCES tenants NOT NULL, sku text NOT NULL, title text NOT NULL,
  digest text NOT NULL REFERENCES artifacts, amount bigint NOT NULL CHECK(amount>0), PRIMARY KEY(org,sku)
);
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY, org text NOT NULL, grant_id uuid NOT NULL,
  case_id text NOT NULL, request_id text NOT NULL, sku text NOT NULL, digest text NOT NULL REFERENCES artifacts,
  rail text NOT NULL CHECK (rail IN ('direct','invoice','x402')), amount bigint NOT NULL CHECK(amount>0),
  quote jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), expires timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'quoted' CHECK(state IN ('quoted','accepted','cancelled','expired')),
  accepted timestamptz, payment text NOT NULL DEFAULT 'unpaid' CHECK(payment IN ('unpaid','pending','due','paid','refunded')),
  tx text, received timestamptz, UNIQUE(org,case_id,request_id), UNIQUE(org,id),
  FOREIGN KEY(org,grant_id) REFERENCES grants(org,id),
  CHECK(payment='unpaid' OR state='accepted'),
  CHECK(payment<>'due' OR rail='invoice'), CHECK(payment<>'pending' OR rail='x402'),
  CHECK(payment NOT IN ('paid','refunded') OR tx IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS order_history ON orders(org,created DESC,id);
CREATE INDEX IF NOT EXISTS committed_budget ON orders(org,accepted) WHERE state='accepted';
CREATE TABLE IF NOT EXISTS attempts (
  order_id uuid PRIMARY KEY REFERENCES orders, nonce text UNIQUE NOT NULL, start_block bigint NOT NULL,
  valid_before bigint NOT NULL, hash text, proofs jsonb, next_check timestamptz NOT NULL DEFAULT now()+interval '2 minutes',
  checked integer NOT NULL DEFAULT 0, done boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS reconciliation_jobs ON attempts(next_check) WHERE NOT done;
CREATE TABLE IF NOT EXISTS movements (
  reference text PRIMARY KEY, org text NOT NULL REFERENCES tenants, amount bigint NOT NULL CHECK(amount>0),
  proof jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, org text NOT NULL REFERENCES tenants,
  order_id uuid, kind text NOT NULL CHECK(kind IN ('invoice','settlement','suspense','refund','release','void')),
  amount bigint NOT NULL CHECK(amount>0), reference text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,order_id) REFERENCES orders(org,id), UNIQUE(reference,kind,order_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_post ON ledger(order_id,kind)
  WHERE kind IN ('invoice','settlement','refund','void');
CREATE INDEX IF NOT EXISTS ledger_history ON ledger(org,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS unique_allocation ON ledger(reference) WHERE kind IN ('settlement','refund');
CREATE INDEX IF NOT EXISTS ledger_period ON ledger(org,created);
CREATE INDEX IF NOT EXISTS expires_sessions ON sessions(expires);
CREATE TABLE IF NOT EXISTS audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders,
  actor text NOT NULL, event text NOT NULL, created timestamptz NOT NULL DEFAULT now(), detail jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_order ON audit(order_id,id);

-- The commercial edition is independent of the immutable publisher's report ID/revision.
CREATE TABLE IF NOT EXISTS report_series (
  root text PRIMARY KEY REFERENCES artifacts, edition integer NOT NULL DEFAULT 1 CHECK(edition>0),
  revoked boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS report_versions (
  root text REFERENCES report_series, edition integer NOT NULL CHECK(edition>0),
  digest text NOT NULL UNIQUE REFERENCES artifacts, generation integer NOT NULL CHECK(generation BETWEEN 1 AND edition),
  facts jsonb NOT NULL, PRIMARY KEY(root,edition)
);
CREATE INDEX IF NOT EXISTS entitled_version ON report_versions(root,generation,edition DESC);
CREATE TABLE IF NOT EXISTS report_events (
  id uuid PRIMARY KEY, root text NOT NULL REFERENCES report_series, seq integer NOT NULL CHECK(seq>1),
  proof jsonb NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(root,seq)
);
CREATE TABLE IF NOT EXISTS alert_reads (
  grant_id uuid REFERENCES grants, event_id uuid REFERENCES report_events,
  seen timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(grant_id,event_id)
);
CREATE INDEX IF NOT EXISTS paid_reports ON orders(org,digest,created) WHERE payment IN ('paid','due');
CREATE INDEX IF NOT EXISTS live_catalog ON catalog(digest);
CREATE TABLE IF NOT EXISTS renewals (
  order_id uuid PRIMARY KEY REFERENCES orders, original uuid NOT NULL REFERENCES orders,
  CHECK(order_id<>original)
);

-- One checkpoint per immutable report series, shared by entitled purchases.
CREATE TABLE IF NOT EXISTS report_monitors (
  root text PRIMARY KEY REFERENCES report_series, protocol text NOT NULL CHECK(protocol IN ('Rillo','ME Guardian')),
  head text NOT NULL REFERENCES artifacts, height integer NOT NULL CHECK(height>0), block_hash text,
  enabled boolean NOT NULL DEFAULT true, behind boolean NOT NULL DEFAULT true,
  failures integer NOT NULL DEFAULT 0, last_error text,
  due timestamptz NOT NULL DEFAULT now(), checked timestamptz, changed timestamptz,
  lease uuid, deadline timestamptz, CHECK((lease IS NULL)=(deadline IS NULL))
);
CREATE INDEX IF NOT EXISTS monitor_due ON report_monitors(due,root) WHERE enabled;
CREATE INDEX IF NOT EXISTS monitor_orders ON orders(digest) WHERE payment IN ('paid','due');

ALTER TABLE report_monitors ADD COLUMN IF NOT EXISTS audit_from integer;

-- Short-lived private offers. Large bytes move to immutable stock only at quotation.
CREATE TABLE IF NOT EXISTS report_searches (
  id uuid PRIMARY KEY, org text NOT NULL, grant_id uuid NOT NULL,
  sku text NOT NULL, selection text NOT NULL, summary jsonb NOT NULL,
  amount bigint NOT NULL CHECK(amount>0), expires timestamptz NOT NULL,
  html bytea NOT NULL, pdf bytea NOT NULL, trust jsonb NOT NULL,
  FOREIGN KEY(org,grant_id) REFERENCES grants(org,id)
);
CREATE INDEX IF NOT EXISTS search_expiry ON report_searches(expires);
CREATE INDEX IF NOT EXISTS search_owner ON report_searches(grant_id,expires);
CREATE UNIQUE INDEX IF NOT EXISTS search_selection ON report_searches(grant_id,selection);
CREATE INDEX IF NOT EXISTS order_cases ON orders(org,case_id,sku) WHERE state='accepted';
CREATE TABLE IF NOT EXISTS report_issues (
  order_id uuid REFERENCES orders, digest text REFERENCES artifacts,
  certificate jsonb NOT NULL, PRIMARY KEY(order_id,digest)
);
