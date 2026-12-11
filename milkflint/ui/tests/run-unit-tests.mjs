import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve('tests');
const files = [];

function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (entry.isFile() && entry.name.endsWith('.test.ts')) files.push(path);
  }
}

collect(root);
if (files.length === 0) {
  console.error('No unit test files found under tests/.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--import', './tests/resolve.ts', '--test', ...files], { stdio: 'inherit' });
if (result.error !== undefined) throw result.error;
process.exitCode = result.status ?? 1;
