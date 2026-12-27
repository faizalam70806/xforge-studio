// Extensions: what another model adds to a table or a form without a change of it.
// Source: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/extensibility/customize-model-elements-extensions

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/engine/engine.ts';
import { practiceData } from '../src/engine/practice/rows.ts';
import { engineFiles, problemsOf, type Source } from '../src/studio/engine-files.ts';
import { ObjectFile } from '../src/studio/object-file.ts';
import { plansFor } from '../src/studio/synchronize.ts';
import { runFiles } from './helpers.ts';
import { add, table } from './studio-helpers.ts';

const sources = (...files: ObjectFile[]): Source[] => files.map((file) => ({ id: `id of ${file.name}`, name: file.name, file }));
const job = (body: string): ObjectFile => ObjectFile.create('AxClass', 'Demo', { code: `class Demo\n{\n    public static void main(Args _args)\n    {\n${body}\n    }\n}\n` });

function problems(all: Source[]): string[] {
  const { files, problems: own } = engineFiles(all);
  return [...own, ...problemsOf(compile(files).diagnostics, files, all)].map(({ id, path, line, message }) => `${id.slice(6)} ${path ?? `line ${line}`}: ${message}`);
}

const CAR = (): ObjectFile => table('Car', { CarId: 'String', Seats: 'Integer' });
function fleet(): ObjectFile {
  const file = ObjectFile.create('AxTableExtension', 'Car.Fleet');
  add(file, '', 'Fields', 'String', { Name: 'FleetPlate', Mandatory: 'Yes' });
  const index = add(file, '', 'Indexes', 'Index', { Name: 'PlateIdx', AllowDuplicates: 'No' });
  add(file, index, 'Fields', 'Field', { DataField: 'FleetPlate' });
  return file;
}

test('the fields and indexes of a table extension belong to the table', () => {
  const body = `        Car car;
        ttsbegin;
        car.CarId = 'C1'; car.Seats = 4;
        info(strFmt('%1', car.validateWrite()));
        car.FleetPlate = 'KA-01';
        info(strFmt('%1', car.validateWrite()));
        car.insert();
        ttscommit;
        select firstonly car where car.FleetPlate == 'KA-01';
        info(car.CarId);
        info(tableStr(Car) + ' ' + fieldStr(Car, FleetPlate));`;
  const all = sources(job(body), CAR(), fleet());
  assert.deepEqual(problems(all), []);
  const run = runFiles(engineFiles(all).files, 'id of Demo', {}, [], { data: practiceData() });
  assert.equal(run.failure, undefined);
  assert.deepEqual(run.log.slice(0, 2), ['The field FleetPlate needs a value.', 'false']);
  assert.deepEqual(run.log.slice(-3), ['true', 'C1', 'Car FleetPlate']);
  // The table itself has not changed.
  assert.equal(all[1].file.xml, CAR().xml);
});

test('Synchronize adds the columns of an extension to the table', () => {
  const before = sources(CAR());
  const first = plansFor({}, before, before).plans[0];
  assert.doesNotMatch(first.sql.join('\n'), /FLEETPLATE/i);
  const after = sources(CAR(), fleet());
  const { plans } = plansFor({ car: first.after! }, after, after.slice(0, 1));
  assert.equal(plans.length, 1);
  assert.match(plans[0].sql.join('\n'), /ALTER TABLE \S*CAR\S* ADD \S*FLEETPLATE/i);
});

test('what is wrong with an extension has its place in the extension', () => {
  const file = fleet();
  const path = add(file, '', 'Fields', 'Integer', { Name: 'Seats' });
  assert.match(problems(sources(CAR(), file)).join('\n'), new RegExp(`^Car\\.Fleet ${path}: .*Seats`));
  assert.match(problems(sources(file)).join('\n'), /^Car\.Fleet : The table Car does not exist in this solution/);
  assert.throws(() => ObjectFile.create('AxTableExtension', 'Car'), /such as Loan\.Fleet/);
  assert.throws(() => ObjectFile.create('AxTable', 'Car.Fleet'), /cannot be a name/);
});
