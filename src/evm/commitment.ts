import { AbiCoder, getAddress, keccak256 } from 'ethers';
import type { Subject } from '../passport/model.ts';

export function passportSubjectKey(network: string, subject: Subject): string {
  const addressScope = subject.kind === 'address';
  return keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ['string', 'string', addressScope ? 'address' : 'string'],
      [network, subject.kind, addressScope ? getAddress(subject.value) : subject.value],
    ),
  );
}

/** Commit the exported bytes, including their encoding, whitespace and final newline. */
export function reportDigest(bytes: Uint8Array): string {
  return keccak256(bytes);
}
