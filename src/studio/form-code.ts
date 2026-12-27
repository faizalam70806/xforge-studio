// The code of a form: one class with a class inside of it for each data source, field and control that has methods.
// The file of F&O keeps the methods of each part on their own. The code editor shows them together, as Visual Studio does.

import { tokenize } from '../engine/lexer.ts';
import { DiagnosticBag } from '../engine/source.ts';
import { indented, joinCode, splitCode } from '../store/fo-files.ts';

export interface Method {
  name: string;
  source: string;
}
/** kind: DataSource, DataField, or that of a control, such as Button. */
export interface Part {
  kind: string;
  name: string;
  methods: Method[];
  /** The fields of a data source. */
  inside: Part[];
}

const headOf = ({ kind, name }: Part): string => `[${kind === 'DataSource' || kind === 'DataField' ? kind : `Control("${kind}")`}]\nclass ${name}\n{\n}`;
const textOf = (part: Part): string => joinCode(headOf(part), [...part.methods.map((m) => m.source), ...part.inside.map(textOf)], '');

export const joinForm = (declaration: string, methods: string[], parts: Part[], empty: string): string => joinCode(declaration, [...methods, ...parts.map(textOf)], empty);

const MODIFIERS = new Set(['public', 'private', 'protected', 'internal', 'final', 'static']);

/** Cuts the classes out that stand directly inside of the first one. */
function cut(code: string): { outer: string; inner: string[] } | string {
  const { tokens } = tokenize(code, new DiagnosticBag({ id: '', name: '', text: code }));
  let [depth, from] = [0, 0];
  let outer = '';
  const inner: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const { word } = tokens[i];
    if (word === '{') depth++;
    else if (word === '}') depth--;
    if (depth !== 1 || word !== 'class' || tokens[i + 1]?.kind !== 'id') continue;
    let first = i;
    while (MODIFIERS.has(tokens[first - 1]?.word)) first--;
    while (tokens[first - 1]?.word === ']') {
      first--;
      while (first > 0 && tokens[first].word !== '[') first--;
    }
    let last = i;
    while (tokens[last] && tokens[last].word !== '{') last++;
    let open = 0;
    for (; last < tokens.length; last++) {
      if (tokens[last].word === '{') open++;
      else if (tokens[last].word === '}' && !--open) break;
    }
    if (last >= tokens.length) return 'a { or a } is missing';
    // The blanks in front of the class, and the empty line above it, go with it.
    const start = code.slice(0, tokens[first].start).search(/(?:\n[ \t]*)*$/);
    outer += code.slice(from, start);
    from = tokens[last].end;
    inner.push(code.slice(code.lastIndexOf('\n', tokens[first].start) + 1, from));
    i = last;
  }
  return { outer: outer + code.slice(from), inner };
}

function readPart(text: string, isInside: boolean): Part | string {
  const code = indented(text, 0);
  const name = /\bclass\s+(\w+)/.exec(code)?.[1] ?? '';
  const [, what, kind] = /^\s*\[\s*(DataSource|DataField|Control)(?:Attribute)?\s*(?:\(\s*["'](\w+)["']\s*\))?\s*\]/i.exec(code) ?? [];
  const isRight = isInside ? /^DataField$/i.test(what ?? '') : what && !/^DataField$/i.test(what) && (kind || !/^Control$/i.test(what));
  if (!isRight) return isInside ? `the class ${name} needs [DataField] in front of it` : `the class ${name} needs [DataSource] or [Control("Button")] in front of it`;
  const parts = cut(code);
  if (typeof parts === 'string') return parts;
  const own = splitCode(parts.outer);
  if (typeof own === 'string') return own;
  // The file has no place for variables of a part.
  if (own[0].declaration.replace(/^[\s\S]*?\{/, '').replace(/\}\s*$/, '').trim()) return `the class ${name} has variables or comments of its own. Put them into the form`;
  const inside = parts.inner.map((t) => (isInside ? 'a field has no classes inside' : readPart(t, true)));
  const wrong = inside.find((p) => typeof p === 'string');
  if (wrong !== undefined) return wrong as string;
  return { kind: kind ?? (isInside ? 'DataField' : 'DataSource'), name, methods: own[0].methods, inside: inside as Part[] };
}

/** Takes the code of a form apart. Gives back the reason when that does not work. */
export function splitForm(code: string): { name: string; declaration: string; methods: Method[]; parts: Part[] } | string {
  const pieces = cut(code);
  if (typeof pieces === 'string') return pieces;
  const own = splitCode(pieces.outer);
  if (typeof own === 'string') return own;
  if (own.length > 1) return 'it has more than one class';
  const parts: Part[] = [];
  for (const text of pieces.inner) {
    const part = readPart(text, false);
    if (typeof part === 'string') return part;
    if (parts.some((p) => p.name.toLowerCase() === part.name.toLowerCase() && (p.kind === 'DataSource') === (part.kind === 'DataSource'))) return `it has the class ${part.name} twice`;
    parts.push(part);
  }
  return { ...own[0], parts };
}
