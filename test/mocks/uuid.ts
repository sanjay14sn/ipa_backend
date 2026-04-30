import { randomUUID } from 'crypto';

export const NIL = '00000000-0000-0000-0000-000000000000';
export const MAX = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

export function v1() {
  return randomUUID();
}

export function v4() {
  return randomUUID();
}

export function v6() {
  return randomUUID();
}

export function v7() {
  return randomUUID();
}

export function validate(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function version(_value: string) {
  return 4;
}

export function parse(value: string) {
  return Buffer.from(value.replace(/-/g, ''), 'hex');
}

export function stringify(value: Uint8Array) {
  const hex = Buffer.from(value).toString('hex').padEnd(32, '0').slice(0, 32);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

const uuid = {
  NIL,
  MAX,
  v1,
  v4,
  v6,
  v7,
  validate,
  version,
  parse,
  stringify,
};

export default uuid;
