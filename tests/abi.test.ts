import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToHex, encodeFunctionCall, keccak256, parseAbi } from '../src/abi.ts';

const erc20 = [
  {
    type: 'function',
    name: 'transfer',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
];

test('computes erc20 selector', () => {
  const call = encodeFunctionCall(erc20, 'transfer', [
    '0x000000000000000000000000000000000000dEaD',
    '100',
  ]);
  assert.equal(call.slice(0, 10), '0xa9059cbb');
  assert.equal(call.slice(10, 74), '000000000000000000000000000000000000000000000000000000000000dead');
  assert.equal(call.slice(74), '0000000000000000000000000000000000000000000000000000000000000064');
});

test('parses abi arrays', () => {
  const abi = parseAbi(JSON.stringify(erc20));
  assert.equal(abi.length, 1);
  assert.equal(abi[0].name, 'transfer');
});

test('encodes dynamic strings', () => {
  const fn = [{ type: 'function', name: 'setName', inputs: [{ type: 'string' }] }];
  const call = encodeFunctionCall(fn, 'setName', ['hello']);
  const selector = bytesToHex(keccak256(new TextEncoder().encode('setName(string)'))).slice(0, 8);
  assert.equal(call.slice(0, 10), '0x' + selector);
  assert.ok(call.endsWith('0000000000000000000000000000000000000000000000000000000000000005' + '68656c6c6f' + '0'.repeat(54)));
});

test('encodes dynamic arrays', () => {
  const fn = [{ type: 'function', name: 'batch', inputs: [{ type: 'uint256[]' }] }];
  const call = encodeFunctionCall(fn, 'batch', [[1, 2]]);
  assert.ok(call.includes('0000000000000000000000000000000000000000000000000000000000000020'));
  assert.ok(call.includes('0000000000000000000000000000000000000000000000000000000000000002'));
});
