import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/persistCancellation.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { persistCancellation } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('cancellation requires a confirmed server request ID', async () => {
  assert.equal(await persistCancellation(async () => ({ success: true, request_id: 17 })), '17');
  for (const response of [null, {}, { success: true }, { success: false, request_id: 17 }]) {
    await assert.rejects(persistCancellation(async () => response), /did not confirm/);
  }
});

test('cancellation preserves the server rejection', async () => {
  const error = new Error('Cancellation already pending');
  await assert.rejects(persistCancellation(async () => { throw error; }), value => value === error);
});
