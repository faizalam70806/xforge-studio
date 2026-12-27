// XML that keeps every byte. The tree holds the pieces of the file as they are written, so that a file
// that nobody changes stays the same, and a change touches only its own place.

import { decode, encode, NEXT } from '../store/xml.ts';

export interface Node {
  name: string;
  /** The tag as it is written, from < to >. */
  open: string;
  parts: (Node | string)[];
  /** Empty for a tag that ends with />. */
  close: string;
}

export interface Tree {
  /** What stands in front of the first element, and behind it. */
  before: string;
  root: Node;
  after: string;
  /** How the file ends its lines and moves them to the right. */
  line: string;
  step: string;
}

/** Gives back nothing when the text is no XML. */
export function readTree(text: string): Tree | undefined {
  const top: Node = { name: '', open: '', parts: [], close: '' };
  const open = [top];
  const start = text.startsWith('\ufeff') ? 1 : 0;
  let words = text.slice(0, start);
  NEXT.lastIndex = start;
  const flush = (): void => {
    if (words) open.at(-1)!.parts.push(words);
    words = '';
  };
  while (NEXT.lastIndex < text.length) {
    const found = NEXT.exec(text);
    if (!found) return undefined;
    const [raw, , closing, name, , isEmpty] = found;
    if (!name) {
      words += raw;
      continue;
    }
    flush();
    if (closing) {
      const node = open.pop()!;
      if (!open.length || node.name !== name) return undefined;
      node.close = raw;
    } else {
      const node: Node = { name, open: raw, parts: [], close: '' };
      open.at(-1)!.parts.push(node);
      if (!isEmpty) open.push(node);
    }
  }
  flush();
  const roots = nodesOf(top);
  if (open.length !== 1 || roots.length !== 1) return undefined;
  const at = top.parts.indexOf(roots[0]);
  const join = (parts: (Node | string)[]): string => parts.join('');
  return { before: join(top.parts.slice(0, at)), root: roots[0], after: join(top.parts.slice(at + 1)), line: text.includes('\r\n') ? '\r\n' : '\n', step: /\n([ \t]+)</.exec(text)?.[1] ?? '\t' };
}

export const writeNode = (node: Node): string => node.open + node.parts.map((part) => (typeof part === 'string' ? part : writeNode(part))).join('') + node.close;
export const writeTree = ({ before, root, after }: Tree): string => before + writeNode(root) + after;

export const nodesOf = (node: Node | undefined): Node[] => node?.parts.filter((part): part is Node => typeof part !== 'string') ?? [];
export const find = (node: Node | undefined, name: string): Node | undefined => nodesOf(node).find((n) => n.name === name);

/** The text directly inside, as the CDATA sections and entities mean it. */
export function textOf(node: Node): string {
  let text = '';
  for (const part of node.parts) {
    if (typeof part !== 'string') continue;
    NEXT.lastIndex = 0;
    while (NEXT.lastIndex < part.length) {
      const found = NEXT.exec(part);
      if (!found) break;
      text += found[1] ?? (found[6] === undefined ? '' : decode(found[6]));
    }
  }
  return text;
}

/** The value of i:type, such as AxTableFieldString. */
export const typeOf = (node: Node): string => /\si:type\s*=\s*["']([^"']*)["']/.exec(node.open)?.[1] ?? '';

/** Puts a text into an element. It is raw XML, so encode it before. */
export function setRaw(node: Node, raw: string): void {
  if (!node.close) {
    node.open = node.open.replace(/\s*\/>$/, '>');
    node.close = `</${node.name}>`;
  }
  node.parts = [raw];
}
export const setText = (node: Node, text: string): void => setRaw(node, encode(text));

/** A new element. With a type it has the form that Visual Studio writes for one of several kinds. */
export const makeNode = ({ line, step }: Tree, name: string, depth: number, type = ''): Node =>
  ({ name, open: `<${name}${type && ` xmlns=""${line}${step.repeat(depth + 1)}i:type="${type}"`} />`, parts: [], close: '' });

const isSpace = (part: Node | string | undefined): boolean => typeof part === 'string' && !part.trim();

/** Puts a new element inside of another one: in front of the given one, or at the end. depth is that of the parent. */
export function insert({ line, step }: Tree, parent: Node, node: Node, depth: number, before?: Node): void {
  const inner = line + step.repeat(depth + 1);
  const at = before ? parent.parts.indexOf(before) : -1;
  // The space in front of the other one stays there, as somebody has written it.
  const hasSpace = isSpace(parent.parts[at - 1]);
  if (at >= 0) return void (hasSpace ? parent.parts.splice(at - 1, 0, inner, node) : parent.parts.splice(at, 0, node, inner));
  if (!nodesOf(parent).length) return setNodes(parent, [inner, node, line + step.repeat(depth)]);
  const last = parent.parts.lastIndexOf(nodesOf(parent).at(-1)!);
  parent.parts.splice(last + 1, 0, inner, node);
}

function setNodes(parent: Node, parts: (Node | string)[]): void {
  setRaw(parent, '');
  parent.parts = parts;
}

/** Takes an element out, with the empty space in front of it. A list without elements ends with />. */
export function remove(parent: Node, node: Node): void {
  const at = parent.parts.indexOf(node);
  const hasSpace = isSpace(parent.parts[at - 1]);
  parent.parts.splice(hasSpace ? at - 1 : at, hasSpace ? 2 : 1);
  if (nodesOf(parent).length || parent.parts.some((part) => (part as string).trim())) return;
  parent.open = `${parent.open.slice(0, -1).trimEnd()} />`;
  parent.parts = [];
  parent.close = '';
}
