// Cosmos TxRaw → TxBody → Any. Only length-delimited fields are exposed to classifiers.
const utf8 = new TextDecoder('utf-8', { fatal: true });
export function lengthFields(bytes, integers) {
  const fields = new Map();
  let offset = 0;
  function varint() {
    let value = 0n;
    for (let shift = 0n; shift < 70n && offset < bytes.length; shift += 7n) {
      const byte = bytes[offset++];
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) return value;
    }
    throw Error('Truncated protobuf varint');
  }
  while (offset < bytes.length) {
    const tag = Number(varint());
    const number = Math.floor(tag / 8), wire = tag % 8;
    if (number < 1 || number >= 2**29) throw Error('Invalid protobuf field');
    if (wire === 0) {
      const value = varint();
      if (integers) {
        if (integers.has(number) || value >= 2n ** 64n) throw Error('Ambiguous staking integer');
        integers.set(number, value.toString());
      }
      continue;
    }
    const size = wire === 2 ? Number(varint()) : wire === 1 ? 8 : wire === 5 ? 4 : -1;
    if (size < 0 || size > bytes.length - offset) throw Error('Invalid protobuf field length');
    if (wire === 2) {
      const values = fields.get(number) ?? [];
      values.push(bytes.subarray(offset, offset + size));
      fields.set(number, values);
    }
    offset += size;
  }
  return fields;
}
export function decodeStake(bytes, withdrawal) {
  const integers = new Map();
  const fields = lengthFields(bytes, integers);
  const actor = utf8.decode(only(fields, 1));
  if (withdrawal) {
    if (!integers.has(2) || fields.has(2)) throw Error('Missing or ambiguous deposit ID');
    return {account:actor, id:integers.get(2)};
  }
  const coin = lengthFields(only(fields, 3));
  return {
    delegator_address:actor,
    validator_address:fields.has(2) ? utf8.decode(only(fields, 2)) : '',
    amount:{denom:utf8.decode(only(coin, 1)), amount:utf8.decode(only(coin, 2))},
  };
}
function only(fields, number) {
  const values = fields.get(number);
  if (values?.length !== 1) throw Error('Missing or ambiguous protobuf field');
  return values[0];
}
export function topLevelMessages(raw) {
  const body = lengthFields(only(lengthFields(raw), 1));
  return (body.get(1) ?? []).map(any => {
    const fields = lengthFields(any);
    return { type:utf8.decode(only(fields,1)), bytes:only(fields,2) };
  });
}
export function decodeBankMessage(bytes) {
  const fields = lengthFields(bytes);
  return {
    from_address: utf8.decode(only(fields,1)), to_address: utf8.decode(only(fields,2)),
    amount: (fields.get(3) ?? []).map(raw => {
      const coin=lengthFields(raw);
      return { denom:utf8.decode(only(coin,1)), amount:utf8.decode(only(coin,2)) };
    }),
  };
}
