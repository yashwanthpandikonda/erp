import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/assignedChangeRequest.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { findAssignedChangeRequest } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);
const request = { id: 17, request_no: 'REQ-17', app_no: 'APP-17', submission_type: 'CHANGE_REQUEST', status: 'PENDING' };

test('an exact server request ID or number resolves an assigned change', () => {
  assert.equal(findAssignedChangeRequest([request], '17'), request);
  assert.equal(findAssignedChangeRequest([request], 'REQ-17'), request);
});

test('missing, ambiguous, closed or unrelated requests cannot be submitted', () => {
  assert.equal(findAssignedChangeRequest([], '17'), undefined);
  assert.equal(findAssignedChangeRequest([request, { ...request }], '17'), undefined);
  assert.equal(findAssignedChangeRequest([{ ...request, status: 'REJECTED' }], '17'), undefined);
  assert.equal(findAssignedChangeRequest([{ ...request, submission_type: 'CANCELLATION' }], '17'), undefined);
});
