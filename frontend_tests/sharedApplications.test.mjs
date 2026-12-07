import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/sharedApplications.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { loadSharedApplications } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('campus, unknown and signed-out roles issue no shared application request', async () => {
  for (const role of ['CAMPUS_COORDINATOR', 'UNKNOWN', undefined]) {
    assert.deepEqual(await loadSharedApplications(role, async () => {
      assert.fail('application request reached the API');
    }), []);
  }
});

test('each application role uses the backend-scoped application list', async () => {
  for (const role of ['SUPER_ADMIN', 'BRANCH_ADMIN', 'MANAGER', 'ASSISTANT_MANAGER', 'TEAM_LEADER', 'CALLER']) {
    let calls = 0;
    assert.deepEqual(await loadSharedApplications(role, async () => {
      calls++;
      return [{ id: 1 }];
    }), [{ id: 1 }]);
    assert.equal(calls, 1);
  }
});
