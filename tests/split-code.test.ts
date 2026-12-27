// While somebody types, the code is broken most of the time. Taking it apart must not fail then, and no letter may get lost.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitCode } from '../src/store/fo-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { CLASS_CODE, TABLE_CODE } from './studio-helpers.ts';

const MORE = `[Marked(1)]
public class CustLoanDemo extends Base
{
    int count = first(1);
    [SysTestMethod, Marked('a')]
    public int second(int _a = 1, str _b = '')
    {
        return values[1];
    }

    /// Third
    void third() { this.second(2); }
}
`;

/** The code with one place cut off, taken out, or with something more. */
function* broken(code: string, inserts = ['[', ']', '(', ')', '{', '}', ';', '=', '"', '/*', ' class ']): Generator<string> {
  for (let i = 0; i <= code.length; i++) {
    yield code.slice(0, i);
    yield code.slice(i);
    yield code.slice(0, i) + code.slice(i + 1);
    for (const more of inserts) yield code.slice(0, i) + more + code.slice(i);
  }
  for (let i = 0; i < code.length; i += 7) for (let j = i; j < code.length; j += 11) yield code.slice(0, i) + code.slice(j);
}

const letters = (text: string): string => [...text.replace(/\s/g, '')].sort().join('');

test('half-written code never stops the page', () => {
  for (const [code, inserts] of [[MORE], [CLASS_CODE, ['/*', '{']], [TABLE_CODE, ['(', '}']]] as const) for (const text of broken(code, inserts && [...inserts])) assert.doesNotThrow(() => splitCode(text), text);
});

test('what an object takes from half-written code comes back whole', () => {
  let taken = 0;
  for (const [code, inserts] of [[MORE], [CLASS_CODE, ['/*']]] as const) {
    for (const text of broken(code, inserts && [...inserts])) {
      const file = ObjectFile.create('AxClass', 'CustLoanDemo');
      if (file.setCode(text) !== undefined) continue;
      taken++;
      assert.equal(letters(file.code), letters(text), text);
      const names = file.methodNames;
      const again = splitCode(file.code);
      assert.ok(typeof again !== 'string', text);
      assert.deepEqual(again[0].methods.map((m) => m.name), names, text);
    }
  }
  assert.ok(taken > 1000, `only ${taken}`);
});

test('a bracket that is not closed yet', () => {
  assert.equal(splitCode('class A\n{\n    void m(int _a\n    {\n    }\n}\n'), 'a ( or a [ is not closed');
  assert.equal(splitCode('class A\n{\n    [SysTestMethod\n    void m()\n    {\n    }\n}\n'), 'a ( or a [ is not closed');
  assert.equal(splitCode('[Marked(\nclass A\n{\n}\n'), 'a ( or a [ is not closed');
  // Inside of a method it is a mistake of that method only.
  const parts = splitCode('class A\n{\n    void m()\n    {\n        info(\n    }\n\n    void n()\n    {\n    }\n}\n');
  assert.ok(typeof parts !== 'string');
  assert.deepEqual([parts[0].methods.map((m) => m.name), parts[0].declaration], [['m', 'n'], 'class A\n{\n}']);
});
