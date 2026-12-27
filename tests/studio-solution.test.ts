// Solutions of Studio: Undo, names, and the way out and in as a .zip file.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/engine/engine.ts';
import { exportSolution, fromPlayground, ImportProblem, importSolution } from '../src/studio/archive.ts';
import { engineFiles, problemsOf } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { newSolution, Solution, type Change } from '../src/studio/solution.ts';
import { StudioDatabase } from '../src/studio/db.ts';
import { practiceTable, TABLES } from '../src/studio/system-objects.ts';
import { Database } from '../src/store/db.ts';
import { readZip, writeZip } from '../src/store/zip.ts';
import { runFiles } from './helpers.ts';
import { add, loanObjects, TABLE_CODE } from './studio-helpers.ts';
import { fetchXppTools, realFiles } from './xpptools.ts';

function loanSolution(): Solution {
  const solution = new Solution(newSolution('Customer loans', 'CustLoans'), []);
  const [project] = solution.info.projects;
  const { id, status, table, demo } = loanObjects();
  for (const file of [id, status, table]) solution.add(project.id, file);
  solution.setProject(project.id, { startup: solution.add(project.id, demo).id });
  return solution;
}

/** All that counts, without the ids of the storage. */
const content = (solution: Solution): unknown => ({
  name: solution.info.name,
  startup: solution.project(solution.info.startup)!.name,
  projects: solution.info.projects.map((p) => ({ name: p.name, model: p.model, startup: solution.get(p.startup)?.name, objects: solution.of(p.id).map(({ kind, name, xml, draft, path, bytes }) => ({ kind, name, xml, draft, path, bytes })) })),
});

test('export and import into an empty browser give the same solution, byte for byte', async () => {
  const solution = loanSolution();
  const table = solution.find('CustLoanTable')!.id;
  // Somebody is in the middle of a change. That comes along too.
  assert.equal(solution.setCode(table, `${TABLE_CODE}// }}`), undefined);
  solution.setCode(solution.find('CustLoanDemo')!.id, 'class CustLoanDemo\n{\n    void half(');
  solution.addProject('Tests', 'CustLoansTest');
  const entries = exportSolution(solution);
  assert.deepEqual(entries.map((e) => e.path), [
    'xforge-solution.json',
    'READ ME.txt',
    'CustLoans/CustLoans/AxClass/CustLoanDemo.xml',
    'CustLoans/CustLoans/AxEdt/CustLoanId.xml',
    'CustLoans/CustLoans/AxEnum/CustLoanStatus.xml',
    'CustLoans/CustLoans/AxTable/CustLoanTable.xml',
  ]);
  // The file has the time in it, in steps of two seconds.
  const time = new Date();
  const zip = await writeZip(entries, time);
  const { info, objects, left } = importSolution(await readZip(zip), 'Other');
  assert.deepEqual(left, []);
  const copy = new Solution(info, objects);
  assert.deepEqual(content(copy), content(solution));
  assert.notEqual(copy.info.id, solution.info.id);
  // The export of the copy is the same file.
  assert.deepEqual(await writeZip(exportSolution(copy), time), zip);
});

test('one project can go out alone', () => {
  const solution = loanSolution();
  const other = solution.addProject('Tests', 'CustLoansTest');
  solution.add(other.id, ObjectFile.create('AxClass', 'LoanTest'));
  const entries = exportSolution(solution, other.id);
  assert.deepEqual(entries.slice(2).map((e) => e.path), ['CustLoansTest/CustLoansTest/AxClass/LoanTest.xml']);
  assert.equal(importSolution(entries, 'x').info.name, 'Tests');
});

test('the folder of a real model comes in and goes out without a change', { skip: fetchXppTools() }, () => {
  const files = realFiles('Ax*').map(({ path, bytes }) => ({ path: `XppTools-main/${path}`, bytes: new Uint8Array(bytes) }));
  files.push({ path: 'XppTools-main/LICENSE', bytes: new Uint8Array([1]) });
  const { info, objects, left } = importSolution(files, 'XppTools');
  assert.deepEqual(left, ['one file outside of the folders of a model']);
  const solution = new Solution(info, objects);
  const back = new Map(exportSolution(solution).map((e) => [e.path, e.bytes]));
  for (const { path, bytes } of files.slice(0, -1)) assert.deepEqual(back.get(path), bytes, path);
  assert.ok(info.projects.some((p) => p.name === 'DEVCommon' && p.model === 'DEVCommon'));
});

test('a .zip without an object says so', () => {
  assert.throws(() => importSolution([{ path: 'a/b.txt', bytes: new Uint8Array() }], 'x'), ImportProblem);
  assert.throws(() => importSolution([], 'x'), ImportProblem);
});

test('Undo and Redo bring back the design, and typed code stays', () => {
  const solution = loanSolution();
  const table = solution.find('CustLoanTable')!.id;
  const before = solution.get(table)!.xml;
  const path = solution.edit(table, (file) => add(file, '', 'Fields', 'Integer', { Name: 'Days' }));
  const code = solution.codeOf(table).replace('RecId != 0', 'RecId > 0');
  assert.equal(solution.setCode(table, code), undefined);
  assert.equal(solution.file(table)!.value(path, 'Name'), 'Days');
  assert.deepEqual(solution.undo(), [table]);
  assert.equal(solution.file(table)!.has(path), false);
  assert.equal(solution.codeOf(table), code);
  assert.equal(solution.get(table)!.xml, before.replace('RecId != 0', 'RecId > 0'));
  solution.redo();
  assert.equal(solution.file(table)!.value(path, 'Name'), 'Days');

  solution.remove(table);
  assert.equal(solution.find('CustLoanTable'), undefined);
  solution.undo();
  assert.equal(solution.codeOf(table), code);
  // Nothing happens when a change is wrong.
  const now = solution.get(table)!.xml;
  assert.throws(() => solution.edit(table, (file) => (file.set('', 'Label', 'x'), file.set(path, 'Name', '1 wrong'))));
  assert.equal(solution.get(table)!.xml, now);
});

test('each change goes to the storage, and one from another tab does not go back', () => {
  const solution = loanSolution();
  const seen: [number, number, boolean][] = [];
  solution.onChange = ({ put, remove }: Change, isRemote) => void seen.push([put.length, remove.length, isRemote]);
  const id = solution.find('CustLoanId')!.id;
  solution.edit(id, (file) => file.set('', 'Label', 'Other'));
  solution.edit(id, (file) => file.set('', 'Label', 'Other'));
  solution.take({ put: [{ ...solution.get(id)!, name: 'CustLoanId' }], remove: [] }, true);
  solution.take({ put: [{ ...solution.get(id)!, solution: 'another one' }], remove: ['unknown'] }, true);
  solution.remove(id);
  assert.deepEqual(seen, [[1, 0, false], [1, 0, true], [0, 1, false]]);
});

test('a name can be there only once', () => {
  const solution = loanSolution();
  const [project] = solution.info.projects;
  assert.throws(() => solution.add(project.id, ObjectFile.create('AxClass', 'custloantable')), /has an object with the name CustLoanTable already/);
  assert.throws(() => solution.add(project.id, ObjectFile.create('AxTable', 'CustTable')), /CustTable comes with XFORGE/);
  assert.throws(() => solution.rename(solution.find('CustLoanId')!.id, 'CustLoanStatus'), /already/);
  assert.throws(() => solution.addProject('customer LOANS', 'x'), /already/);
  assert.throws(() => solution.removeProject(project.id), /needs a project/);
});

test('a new name of an object goes into its code', () => {
  const solution = loanSolution();
  const { id } = solution.find('CustLoanDemo')!;
  solution.rename(id, 'LoanDemo');
  assert.match(solution.codeOf(id), /^internal final class LoanDemo\n/);
  assert.equal(solution.file(id)!.name, 'LoanDemo');
  solution.undo();
  assert.match(solution.codeOf(id), /^internal final class CustLoanDemo\n/);
});

test('a project of the playground becomes a solution that runs', () => {
  const { info, objects, left } = fromPlayground('My loans', [
    { kind: 'class', name: 'Hello', text: 'class Hello\n{\n    public static void main(Args _args)\n    {\n        Pet pet;\n        pet.Name = "Rex";\n        pet.insert();\n        info(strFmt("%1 %2", pet.Name, pet.Kind));\n    }\n}\n' },
    { kind: 'enum', name: 'PetKind', text: '{"extensible":false,"elements":[\n{"name":"Dog","label":"Dog","value":0}\n]}' },
    { kind: 'table', name: 'Pet', text: 'public class Pet extends common\n{\n}\n/*@table\n{"label":"","type":"Regular","company":true,"created":false,"modified":false,"fields":[\n{"name":"Name","type":"Name","label":"","mandatory":false},\n{"name":"Kind","type":"PetKind","label":"","mandatory":false}\n],"indexes":[\n]}\n*/' },
  ]);
  assert.deepEqual(left, []);
  const solution = new Solution(info, objects);
  assert.deepEqual(solution.of(info.projects[0].id).map((o) => `${o.kind} ${o.name}`), ['AxClass Hello', 'AxTable Pet', 'AxEnum PetKind']);
  const { files, problems } = engineFiles(solution.sources, solution.labels);
  assert.deepEqual([...problems, ...problemsOf(compile(files).diagnostics, files, solution.sources)], []);
  assert.deepEqual(runFiles(files, solution.find('Hello')!.id).log, ['Rex Dog']);
});

test('the practice tables open like own ones', () => {
  for (const name of TABLES) {
    const file = practiceTable(name)!;
    assert.equal(file.name, name);
    assert.ok(file.list('', 'Fields').length, name);
  }
  assert.equal(practiceTable('Nothing'), undefined);
});

test('the storage of the playground is as before, so an older page can open it again', () => {
  const opened: [string, number, string[]][] = [];
  const storage = {
    open(name: string, version: number) {
      const made: string[] = [];
      opened.push([name, version, made]);
      const request = { result: { createObjectStore: (store: string) => (made.push(store), { createIndex: () => undefined }) }, onupgradeneeded: (_: object) => undefined };
      queueMicrotask(() => request.onupgradeneeded({ oldVersion: 0 }));
      return request;
    },
  };
  Object.assign(globalThis, { indexedDB: storage });
  void Database.open();
  void StudioDatabase.open();
  return new Promise<void>((done) => setTimeout(done)).then(() => {
    assert.deepEqual(opened, [['xpp-playground', 3, ['items', 'data', 'versions', 'folders']], ['xforge-studio', 1, ['solutions', 'objects', 'data']]]);
  });
});
