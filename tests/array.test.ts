import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionCall } from '../src/abi.ts';

test('encodes fixed array words', () => {
  const fn = [{ type: 'function', name: 'pair', inputs: [{ type: 'uint256[2]' }] }];
  const call = encodeFunctionCall(fn, 'pair', [[7, 9]]);
  assert.ok(call.endsWith('00000000000000000000000000000000000000000000000000000000000000070000000000000000000000000000000000000000000000000000000000000009'));
});

test('encodes nested dynamic tails', () => {
  const fn = [{ type: 'function', name: 'rows', inputs: [{ type: 'uint256[][]' }] }];
  const call = encodeFunctionCall(fn, 'rows', [[[1], [2, 3]]]);
  assert.ok(call.includes('0000000000000000000000000000000000000000000000000000000000000040'));
  assert.ok(call.includes('0000000000000000000000000000000000000000000000000000000000000080'));
});
