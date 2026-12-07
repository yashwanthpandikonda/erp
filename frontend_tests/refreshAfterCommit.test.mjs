import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/refreshAfterCommit.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { refreshAfterCommit } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('a failed read after commit is reported without retrying the read or write', async () => {
  let reads = 0;
  assert.equal(await refreshAfterCommit(async () => {
    reads++;
    throw new Error('Network unavailable');
  }), false);
  assert.equal(reads, 1);
});

test('successful refresh returns a fresh state result', async () => {
  assert.equal(await refreshAfterCommit(async () => {}), true);
});
