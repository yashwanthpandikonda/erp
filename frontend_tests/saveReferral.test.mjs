import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/saveReferral.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { saveReferral } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('waits for persistence and returns the exact server record', async () => {
  let complete;
  let finished = false;
  const pending = saveReferral(() => new Promise(resolve => { complete = resolve; }))
    .then(record => { finished = true; return record; });
  await Promise.resolve();
  assert.equal(finished, false);
  const record = { id: 42, app_no: 'APP-2026-000042' };
  complete(record);
  assert.equal(await pending, record);
});

test('backend validation, authorization and network errors cannot produce success', async () => {
  for (const error of [new Error('Invalid college'), new Error('Wrong branch'), new TypeError('Failed to fetch')]) {
    await assert.rejects(saveReferral(async () => { throw error; }), actual => actual === error);
  }
});

test('missing server identity cannot produce success', async () => {
  for (const record of [undefined, {}, { id: 42 }, { app_no: 'APP-2026-000042' }]) {
    await assert.rejects(saveReferral(async () => record), /did not confirm/);
  }
});
