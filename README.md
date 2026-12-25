# abi-calldata-enc

Small TypeScript CLI that builds Ethereum function calldata from a JSON ABI and an argument list. It supports basic ABI values, dynamic arrays, strings, and JSONL batch input without npm packages.

```sh
node --experimental-strip-types src/cli.ts erc20.json transfer --args 0xabc,100
```

Pipe one JSON array per line with `--jsonl` to encode a batch.

Run the tests with `npm test`.
