import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/courseChange.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { getChangedCourse } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('course changes contain only the revised course', () => {
  assert.deepEqual(getChangedCourse('B.Tech', ' MBA '), { courseOfInterest: 'MBA' });
});

test('empty and unchanged course values cannot submit a change', () => {
  assert.equal(getChangedCourse('MBA', ' MBA '), null);
  assert.equal(getChangedCourse('MBA', ''), null);
});
