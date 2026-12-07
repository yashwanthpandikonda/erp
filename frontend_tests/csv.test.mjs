import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/utils/csv.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { csvCell, serializeCsv } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('serializes quotes, commas, line breaks and empty cells', () => {
  assert.equal(serializeCsv(['a', 'b'], [['x,"y"\nz', null]]), '"a","b"\r\n"x,""y""\nz",""\r\n');
});

test('neutralizes spreadsheet formula prefixes even after whitespace', () => {
  for (const value of ['=1+1', '  +1', '-1', '@SUM(A1)', '\ttext', '\ntext', '\rtext']) {
    assert.equal(csvCell(value), '"' + "'" + value + '"');
  }
  assert.equal(csvCell('A+B'), '"A+B"');
});
