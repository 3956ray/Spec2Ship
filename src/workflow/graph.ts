import { randomUUID } from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

export const roles = {
  'grok-research': 'grok-bot',
  'codex-implementation': 'codex',
  'antigravity-verification': 'antigravity',
} as const;

export type ActiveStage = keyof typeof roles;
export type Stage = ActiveStage | 'completed' | 'rehearsed';

export interface Reply {
  requestId: string;
  role: (typeof roles)[ActiveStage];
  origin: 'fresh' | 'historical' | 'fixture';
  decision: 'done' | 'changes_requested';
  summary: string;
  evidence: string[];
}

export interface Run {
  id: string;
  task: string;
  contextSource?: string;
  contextDigest: string;
  manifestDigest: string | null;
  revision: number;
  stage: Stage;
  requestId: string | null;
  history: Array<Reply & { receivedAt: string }>;
}

export function active(stage: Stage): stage is ActiveStage {
  return Object.hasOwn(roles, stage);
}

export function parseReply(input: unknown): Reply {
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw Error('Expected a response object');
  const data = input as Record<string, unknown>;
  const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  if (!nonempty(data.requestId) || !nonempty(data.summary))
    throw Error('Expected nonempty requestId and summary');
  if (!Object.values(roles).some(role => role === data.role)) throw Error('Unknown role');
  if (data.origin !== 'fresh' && data.origin !== 'historical' && data.origin !== 'fixture')
    throw Error('Expected origin fresh, historical, or fixture');
  if (data.decision !== 'done' && data.decision !== 'changes_requested')
    throw Error('Expected decision done or changes_requested');
  if (!Array.isArray(data.evidence) || !data.evidence.length || !data.evidence.every(nonempty))
    throw Error('Include at least one evidence reference or observed result');
  return {
    requestId: data.requestId, role: data.role as Reply['role'], origin: data.origin,
    decision: data.decision, summary: data.summary, evidence: data.evidence,
  };
}

const state = Annotation.Root({ run: Annotation<Run>(), reply: Annotation<Reply>() });
type Inputs = typeof state.State;

function advance({ run, reply }: Inputs, next: Stage): { run: Run } {
  return { run: {
    ...run, stage: next, revision: run.revision + 1,
    requestId: active(next) ? randomUUID() : null,
    history: [...run.history, { ...reply, receivedAt: new Date().toISOString() }],
  } };
}

function verification(input: Inputs) {
  if (input.reply.decision === 'changes_requested') return advance(input, 'codex-implementation');
  const allFresh = input.reply.origin === 'fresh' && input.run.history.every(item => item.origin === 'fresh');
  return advance(input, allFresh ? 'completed' : 'rehearsed');
}

// A desktop participant returns one receipt per invocation; the journal persists its boundary.
const workflow = new StateGraph(state)
  .addNode('grok-research', (input: Inputs) => advance(input, 'codex-implementation'))
  .addNode('codex-implementation', (input: Inputs) => advance(input, 'antigravity-verification'))
  .addNode('antigravity-verification', verification)
  .addConditionalEdges(START, ({ run, reply }: Inputs) => {
    if (!active(run.stage)) throw Error('Run is already closed');
    if (run.requestId !== reply.requestId) throw Error('Stale or mismatched requestId');
    if (roles[run.stage] !== reply.role) throw Error('Unexpected role for current stage');
    if (reply.decision === 'changes_requested' && run.stage !== 'antigravity-verification')
      throw Error('Only the independent verifier may return changes_requested');
    return run.stage;
  }, ['grok-research', 'codex-implementation', 'antigravity-verification'])
  .addEdge('grok-research', END)
  .addEdge('codex-implementation', END)
  .addEdge('antigravity-verification', END)
  .compile();

export async function applyReply(run: Run, input: unknown): Promise<Run> {
  const result = await workflow.invoke({ run, reply: parseReply(input) }, { callbacks: [] });
  return result.run;
}
