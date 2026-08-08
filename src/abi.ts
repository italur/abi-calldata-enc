export type AbiParameter = {
  name?: string;
  type: string;
  components?: AbiParameter[];
};

export type AbiFunction = {
  type: string;
  name: string;
  inputs: AbiParameter[];
  outputs?: AbiParameter[];
  stateMutability?: string;
};

const MASK = (1n << 64n) - 1n;

const ROT = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
];

const RC = [
  0x0000000000000001n, 0x0000000000008082n,
  0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n,
  0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn,
  0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n,
  0x0000000080000001n, 0x8000000080008008n,
];

function rotl(value: bigint, shift: number): bigint {
  const n = BigInt(shift % 64);
  if (n === 0n) return value & MASK;
  return ((value << n) | (value >> (64n - n))) & MASK;
}

function keccakF(state: bigint[]): void {
  for (let round = 0; round < 24; round += 1) {
    const c = Array(5).fill(0n);
    for (let x = 0; x < 5; x += 1) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    const d = Array(5).fill(0n);
    for (let x = 0; x < 5; x += 1) {
      d[x] = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
    }
    for (let y = 0; y < 5; y += 1) {
      for (let x = 0; x < 5; x += 1) {
        state[x + 5 * y] ^= d[x];
      }
    }
    const b = Array(25).fill(0n);
    for (let y = 0; y < 5; y += 1) {
      for (let x = 0; x < 5; x += 1) {
        const target = y + 5 * ((2 * x + 3 * y) % 5);
        b[target] = rotl(state[x + 5 * y], ROT[x + 5 * y]);
      }
    }
    for (let y = 0; y < 5; y += 1) {
      for (let x = 0; x < 5; x += 1) {
        const i = x + 5 * y;
        state[i] = (b[i] ^ ((~b[(x + 1) % 5 + 5 * y]) & b[(x + 2) % 5 + 5 * y])) & MASK;
      }
    }
    state[0] ^= RC[round];
  }
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error('hex length must be even');
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error('invalid hex');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function keccak256(input: Uint8Array): Uint8Array {
  const rate = 136;
  const state = Array(25).fill(0n);
  const padded = new Uint8Array(Math.floor(input.length / rate) * rate + rate);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let i = 0; i < rate; i += 1) {
      state[Math.floor(i / 8)] ^= BigInt(padded[offset + i]) << BigInt(8 * (i % 8));
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    out[i] = Number((state[Math.floor(i / 8)] >> BigInt(8 * (i % 8))) & 0xffn);
  }
  return out;
}

export function parseAbi(text: string): AbiFunction[] {
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed)) throw new Error('ABI must be a JSON array');
  return parsed.filter((item): item is AbiFunction => {
    if (!item || typeof item !== 'object') return false;
    const record = item as Record<string, unknown>;
    return record.type === 'function' && typeof record.name === 'string' && Array.isArray(record.inputs);
  });
}

export function findFunction(abi: AbiFunction[], name: string): AbiFunction {
  const found = abi.find((item) => item.name === name);
  if (!found) throw new Error('function not found: ' + name);
  return found;
}

function splitType(type: string): { base: string; suffixes: string[] } {
  const match = /^(.*?)((?:\[\d*\])*)$/.exec(type);
  if (!match) throw new Error('bad type ' + type);
  const suffixes: string[] = [];
  const re = /\[(\d*)\]/g;
  let part = re.exec(match[2]);
  while (part) {
    suffixes.push(part[1]);
    part = re.exec(match[2]);
  }
  return { base: match[1], suffixes };
}

function normalizeBase(base: string): string {
  if (base === 'uint') return 'uint256';
  if (base === 'int') return 'int256';
  return base;
}

export function canonicalType(param: AbiParameter): string {
  const { base, suffixes } = splitType(param.type);
  let result = base;
  if (base === 'tuple') {
    const components = param.components ?? [];
    result = '(' + components.map(canonicalType).join(',') + ')';
  } else {
    result = normalizeBase(base);
  }
  for (const suffix of suffixes) result += '[' + suffix + ']';
  return result;
}

function withoutLastSuffix(param: AbiParameter, base: string, suffixes: string[]): AbiParameter {
  return { ...param, type: base + suffixes.slice(0, -1).map((suffix) => '[' + suffix + ']').join('') };
}

function isDynamic(param: AbiParameter): boolean {
  const { base, suffixes } = splitType(param.type);
  if (suffixes.length > 0) {
    const last = suffixes[suffixes.length - 1];
    if (last === '') return true;
    return isDynamic(withoutLastSuffix(param, base, suffixes));
  }
  if (base === 'string' || base === 'bytes') return true;
  if (base === 'tuple') return (param.components ?? []).some(isDynamic);
  return false;
}

function staticSize(param: AbiParameter): number {
  const { base, suffixes } = splitType(param.type);
  if (suffixes.length > 0) {
    const last = suffixes[suffixes.length - 1];
    if (last === '') return 32;
    return Number(last) * staticSize(withoutLastSuffix(param, base, suffixes));
  }
  if (base === 'string' || base === 'bytes') return 32;
  if (base === 'tuple') return (param.components ?? []).reduce((sum, item) => sum + staticSize(item), 0);
  return 32;
}

function padWord(hex: string): string {
  if (hex.length > 64) throw new Error('word overflow');
  return hex.padStart(64, '0');
}

function padRight(hex: string): string {
  const remainder = hex.length % 64;
  if (remainder === 0) return hex;
  return hex + '0'.repeat(64 - remainder);
}

function toBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('unsafe number');
    return BigInt(value);
  }
  if (typeof value === 'string' && value.length > 0) return BigInt(value);
  throw new Error('expected integer');
}

function encodeUint(value: unknown, bits: number): string {
  const number = toBigInt(value);
  const limit = 1n << BigInt(bits);
  if (number < 0n || number >= limit) throw new Error('uint out of range');
  return padWord(number.toString(16));
}

function encodeInt(value: unknown, bits: number): string {
  const number = toBigInt(value);
  const min = -(1n << BigInt(bits - 1));
  const max = (1n << BigInt(bits - 1)) - 1n;
  if (number < min || number > max) throw new Error('int out of range');
  const twos = number < 0n ? (1n << BigInt(bits)) + number : number;
  return padWord(twos.toString(16));
}

function encodeAddress(value: unknown): string {
  const text = String(value).replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{40}$/.test(text)) throw new Error('address must be 20 bytes');
  return padWord(text.toLowerCase());
}

function encodeBool(value: unknown): string {
  if (value === true || value === 'true' || value === 1 || value === '1') return padWord('1');
  if (value === false || value === 'false' || value === 0 || value === '0') return padWord('0');
  throw new Error('expected boolean');
}

function encodeFixedBytes(value: unknown, size: number): string {
  const text = String(value).replace(/^0x/, '');
  if (text.length > size * 2) throw new Error('bytes value too long');
  if (text.length % 2 !== 0) throw new Error('bytes value must be even hex');
  return padRight(text.toLowerCase().padEnd(size * 2, '0'));
}

function encodeBytes(value: unknown): string {
  const text = String(value).replace(/^0x/, '');
  if (text.length % 2 !== 0) throw new Error('bytes value must be even hex');
  return padWord((text.length / 2).toString(16)) + padRight(text.toLowerCase());
}

function encodeString(value: unknown): string {
  const bytes = new TextEncoder().encode(String(value));
  return padWord(bytes.length.toString(16)) + padRight(bytesToHex(bytes));
}

function encodeValue(param: AbiParameter, value: unknown): string {
  const { base, suffixes } = splitType(param.type);
  if (suffixes.length > 0) {
    const last = suffixes[suffixes.length - 1];
    const inner = withoutLastSuffix(param, base, suffixes);
    if (last === '') {
      if (!Array.isArray(value)) throw new Error('expected array for ' + param.type);
      const body = encodeSequence(Array(value.length).fill(inner), value);
      return padWord(value.length.toString(16)) + body;
    }
    const length = Number(last);
    if (!Array.isArray(value) || value.length !== length) throw new Error('expected fixed array for ' + param.type);
    return encodeSequence(Array(length).fill(inner), value);
  }
  if (base === 'tuple') {
    const components = param.components ?? [];
    if (!Array.isArray(value)) throw new Error('expected tuple value');
    return encodeSequence(components, value);
  }
  if (base === 'string') return encodeString(value);
  if (base === 'bytes') return encodeBytes(value);
  if (base.startsWith('bytes')) return encodeFixedBytes(value, Number(base.slice(5)));
  if (base === 'address') return encodeAddress(value);
  if (base === 'bool') return encodeBool(value);
  if (base.startsWith('uint')) return encodeUint(value, Number(base.slice(4) || '256'));
  if (base.startsWith('int')) return encodeInt(value, Number(base.slice(3) || '256'));
  throw new Error('unsupported type ' + param.type);
}

function encodeSequence(params: AbiParameter[], values: unknown[]): string {
  if (values.length !== params.length) throw new Error('argument count mismatch');
  let headSize = 0;
  for (const param of params) headSize += isDynamic(param) ? 32 : staticSize(param);
  const heads: string[] = [];
  const tails: string[] = [];
  let tailOffset = headSize;
  for (let i = 0; i < params.length; i += 1) {
    const param = params[i];
    const value = values[i];
    if (isDynamic(param)) {
      heads.push(padWord(tailOffset.toString(16)));
      const tail = encodeValue(param, value);
      tails.push(tail);
      tailOffset += tail.length / 2;
    } else {
      heads.push(encodeValue(param, value));
    }
  }
  return heads.join('') + tails.join('');
}

export function encodeFunctionCall(abi: AbiFunction[], name: string, args: unknown[]): string {
  const fn = findFunction(abi, name);
  const signature = fn.name + '(' + fn.inputs.map(canonicalType).join(',') + ')';
  const selector = bytesToHex(keccak256(new TextEncoder().encode(signature))).slice(0, 8);
  return '0x' + selector + encodeSequence(fn.inputs, args);
}
