import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { encodeFunctionCall, parseAbi } from './abi.ts';

type CliOptions = {
  abiPath: string;
  functionName: string;
  args: string[];
  jsonl: boolean;
};

const USAGE = 'usage: abienc <abi.json> <function> [--args a,b] [--jsonl]';

function splitArgs(text: string): string[] {
  if (text.trim().length === 0) return [];
  return text.split(',').map((part) => part.trim());
}

function coerceArg(text: string): unknown {
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

function coerceArgs(args: string[]): unknown[] {
  return args.map(coerceArg);
}

function parseCli(argv: string[]): CliOptions {
  let abiPath = '';
  let functionName = '';
  let argsText = '';
  let jsonl = false;
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === '--jsonl') {
      jsonl = true;
      continue;
    }
    if (item === '--args') {
      argsText = argv[i + 1] ?? '';
      i += 1;
      continue;
    }
    if (item.startsWith('--args=')) {
      argsText = item.slice(7);
      continue;
    }
    if (item.startsWith('--')) throw new Error('unknown option ' + item);
    if (abiPath.length === 0) {
      abiPath = item;
    } else if (functionName.length === 0) {
      functionName = item;
    } else {
      throw new Error('unexpected argument ' + item);
    }
  }
  if (abiPath.length === 0 || functionName.length === 0) throw new Error(USAGE);
  return { abiPath, functionName, args: splitArgs(argsText), jsonl };
}

function parseJsonlArgs(line: string): unknown[] {
  const parsed = JSON.parse(line) as unknown;
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    const record = parsed as { args?: unknown };
    if (Array.isArray(record.args)) return record.args;
  }
  throw new Error('jsonl line must be an array or an object with args');
}

async function main(): Promise<void> {
  const options = parseCli(process.argv.slice(2));
  const abi = parseAbi(readFileSync(options.abiPath, 'utf8'));
  if (!options.jsonl) {
    const calldata = encodeFunctionCall(abi, options.functionName, coerceArgs(options.args));
    process.stdout.write(calldata + '\n');
    return;
  }
  const reader = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of reader) {
    if (line.trim().length === 0) continue;
    const calldata = encodeFunctionCall(abi, options.functionName, parseJsonlArgs(line));
    process.stdout.write(JSON.stringify({ function: options.functionName, calldata }) + '\n');
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(message + '\n');
    process.exitCode = 1;
  });
}
