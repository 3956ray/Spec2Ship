// Heights are local to the snapshot's network. Amounts use integer base units.
export interface TransferTerms {
  readonly recipient: string;
  readonly asset: string;
  readonly amount: bigint;
}

export interface GrantEvidence {
  readonly source: string;
  readonly owner: string;
  readonly delegate: string;
  readonly recipient: string;
  readonly asset: string;
  readonly remainingAllowance: bigint;
}

export interface AcceptedTask {
  /** Issuer-qualified ID of an accepted single-payment task. */
  readonly id: string;
  readonly source: string;
  readonly owner: string;
  readonly executor: string;
  readonly acceptedHeight: number;
  readonly terms: TransferTerms;
  readonly deadlineHeight: number;
  /** The issuer's reconciled record establishes finality and responsibility. */
  readonly failureFinding?: { readonly source: string; readonly height: number };
}

export interface ExecutionDetails {
  /** Network-local transaction hash and message path. */
  readonly id: string;
  readonly source: string;
  readonly height: number;
  readonly owner: string;
  readonly executor: string;
  readonly submitted: TransferTerms;
  /** Resolved by the adapter at the execution height, including prior spend. */
  readonly grant?: GrantEvidence;
  readonly task?: AcceptedTask;
}

export type Execution = ExecutionDetails &
  (
    | { readonly receipt: 'settled'; readonly received: TransferTerms }
    | { readonly receipt: 'reverted' | 'unconfirmed'; readonly received?: never }
  );

export interface AddressBinding {
  readonly identity: string;
  readonly address: string;
  readonly fromHeight: number;
  readonly untilHeight?: number;
  readonly source: string;
}

export interface Snapshot {
  readonly label: string;
  readonly network: string;
  readonly throughHeight: number;
  readonly addresses: readonly string[];
  readonly identities: readonly string[];
  readonly bindings: readonly AddressBinding[];
  readonly executions: readonly Execution[];
}

export type Subject = { kind: 'address' | 'me-id'; value: string };
