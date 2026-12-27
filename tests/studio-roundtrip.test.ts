// Studio must not change what it does not know. These tests read real object files and write them again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS, ObjectFile, type Path } from '../src/studio/object-file.ts';
import { find, nodesOf, readTree } from '../src/studio/xml-tree.ts';
import { fetchXppTools, realFiles } from './xpptools.ts';

const skip = fetchXppTools() ?? false;
const files = skip ? [] : realFiles(...KINDS);
const read = (bytes: Uint8Array): ObjectFile => ObjectFile.read(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))!;
const bytesOf = (file: ObjectFile): Buffer => Buffer.from(file.xml);

/** Every node that Studio can show, from the object to the inside. */
function* paths(file: ObjectFile, path: Path = ''): Generator<Path> {
  yield path;
  for (const { tag } of file.shapeOf(path)?.lists ?? []) for (const own of file.list(path, tag)) yield* paths(file, own);
}

test('the number of files is what the commit has', { skip }, () => {
  assert.deepEqual(Object.fromEntries(KINDS.map((kind) => [kind, files.filter((f) => f.path.includes(`/${kind}/`)).length])), { AxEnum: 39, AxEdt: 42, AxTable: 89, AxClass: 169, AxForm: 51, AxMenuItemDisplay: 51, AxTableExtension: 6, AxFormExtension: 8, AxQuery: 7, AxSecurityRole: 6, AxSecurityDuty: 3, AxSecurityPrivilege: 48 });
});

test('every table, data type, enum and class is the same after reading and writing, byte for byte', { skip }, () => {
  for (const { path, bytes } of files) assert.ok(bytes.equals(bytesOf(read(bytes))), path);
});

test('giving every property its own value and every class its own code changes nothing', { skip }, () => {
  let values = 0;
  for (const { path, bytes } of files) {
    const file = read(bytes);
    for (const node of paths(file)) {
      const { known, others } = file.properties(node);
      for (const { tag } of known) {
        const value = file.written(node, tag);
        if (value !== undefined) file.set(node, tag, value), values++;
      }
      // Whatever a file says has to be in the window, even when this program does not know it.
      for (const tag of others) assert.notEqual(file.written(node, tag), undefined, `${path} ${node} ${tag}`);
    }
    if (file.hasCode) assert.equal(file.setCode(file.code), undefined, path);
    assert.ok(bytes.equals(bytesOf(file)), path);
  }
  assert.ok(values > 4000, `only ${values} values`);
});

/**
 * The exceptions. In these three, a comment stands behind the last line of a method. In the code editor nobody can see to which method
 * a comment between two of them belongs, so after an edit it goes to the one below. No text is lost.
 */
// DEVFormQueryInfo has macros behind its variables, which go to the method below in the same way.
const COMMENT_MOVES = ['DEVFormQueryInfo', 'DEVDimensionHelper', 'DEVIntegProcessDMF', 'DEVIntegTutorialExportPurchLoad'];

test('what somebody adds and takes away again leaves no trace', { skip }, () => {
  for (const { path, bytes } of files) {
    const file = read(bytes);
    for (const node of [...paths(file)]) {
      for (const { tag, item, news } of file.shapeOf(node)!.lists) {
        if (item && file.xmlOf(node).includes(`<${tag}`)) for (const kind of news) file.removeAt(file.addTo(node, tag, kind));
      }
      const { known } = file.properties(node);
      for (const { tag, input, standard } of known) {
        if (file.written(node, tag) !== undefined || input === 'name') continue;
        file.set(node, tag, input === 'number' ? '7' : 'Something');
        file.set(node, tag, standard ?? '');
      }
    }
    if (file.hasCode) {
      const { code } = file;
      const end = code.lastIndexOf('}');
      assert.equal(file.setCode(`${code.slice(0, end)}\n    void somethingNew()\n    {\n    }\n${code.slice(end)}`), undefined, path);
      assert.equal(file.methodNames.at(-1), 'somethingNew');
      file.setCode(code);
    }
    assert.equal(bytes.equals(bytesOf(file)), !(file.hasCode && COMMENT_MOVES.includes(file.name)), path);
    const letters = (text: string): string => [...text.replace(/\s/g, '')].sort().join('');
    assert.equal(letters(file.xml), letters(read(bytes).xml), path);
  }
});

/** Makes the same object from nothing, with the steps that somebody takes in the window. */
function rebuild(from: ObjectFile): ObjectFile {
  const to = ObjectFile.create(from.kind, from.name, { type: from.typeOf(''), code: from.hasCode ? from.code : undefined });
  const copy = (path: Path): void => {
    // The order in which somebody fills in the properties must not matter.
    for (const { tag } of from.properties(path).known.toReversed()) to.set(path, tag, from.written(path, tag) ?? '');
    for (const { tag, item, news } of from.shapeOf(path)!.lists) {
      for (const old of to.list(path, tag).toReversed()) to.removeAt(old);
      if (item) for (const own of from.list(path, tag)) {
        const made = to.addTo(path, tag, news.find((n) => (n.type ?? '') === from.typeOf(own)) ?? { label: '', name: '', type: from.typeOf(own) }, from.value(own, 'Name'));
        assert.equal(made, own);
        copy(own);
      }
    }
  };
  copy('');
  return to;
}

/** Why a file cannot be made again byte for byte in the window. */
const REASONS = {
  'empty lines': 'Only empty lines and blanks differ. An editor shows them only between the methods, not at the ends of the parts.',
  'other properties': 'The file has a property that the window shows but does not change, such as Is System Generated from a wizard.',
  'no access level': 'An older file has no Subscriber Access Level. A new table has it.',
  'no declaration': 'A file from a wizard has no declaration. A new table has one.',
  'old relations': 'The file has the older kind of relations inside of a data type.',
  'array elements': 'The file has array elements. The window shows them and does not add new ones.',
  'comment between methods': 'See COMMENT_MOVES.',
};

test('an object that is made again from nothing is the same file as that of Visual Studio', { skip }, () => {
  const counts: Partial<Record<keyof typeof REASONS, number>> = {};
  let same = 0;
  // Forms and extensions have too much that Studio only keeps.
  for (const { path, bytes } of files.filter((f) => !/\/Ax(Form|MenuItemDisplay|TableExtension|FormExtension|Query|Security\w+)\//.test(f.path))) {
    const from = read(bytes);
    const made = rebuild(from).xml;
    if (made === from.xml) {
      same++;
      continue;
    }
    const { root } = readTree(from.xml)!;
    const packed = (text: string): string => text.replace(/\s+/g, '');
    const found = new Set<keyof typeof REASONS>();
    if (hasOthers(from, '')) found.add('other properties');
    if (from.kind === 'AxTable' && !find(root, 'SubscriberAccessLevel')) found.add('no access level');
    if (from.hasCode && !find(find(root, 'SourceCode'), 'Declaration')) found.add('no declaration');
    if (nodesOf(find(root, 'Relations')).some((n) => n.name === 'AxEdtRelation')) found.add('old relations');
    if (nodesOf(find(root, 'ArrayElements')).length) found.add('array elements');
    if (COMMENT_MOVES.includes(from.name)) found.add('comment between methods');
    if (!found.size) {
      assert.equal(packed(made), packed(from.xml), path);
      found.add('empty lines');
    }
    for (const reason of found) counts[reason] = (counts[reason] ?? 0) + 1;
  }
  assert.deepEqual({ same, ...counts }, {
    same: 171, 'empty lines': 121, 'other properties': 32, 'no access level': 26, 'no declaration': 8, 'comment between methods': 3, 'old relations': 1, 'array elements': 1,
  });
});

function hasOthers(file: ObjectFile, path: Path): boolean {
  return file.properties(path).others.length > 0 || (file.shapeOf(path)?.lists ?? []).some(({ tag }) => file.list(path, tag).some((own) => hasOthers(file, own)));
}
