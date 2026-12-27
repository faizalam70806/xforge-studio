// What Studio looks like: the open solution, tabs, trees and sizes. The playground has its own.

import { load, loadView, save, type Theme } from '../ui/view-state.ts';
import type { Place } from './ui/schema-explorer.ts';

export interface StudioView {
  solution?: string;
  /** design or code, a colon, and the object. One that comes with XFORGE has an @ in front of its name. */
  tabs: string[];
  active?: string;
  expanded: string[];
  explorer: boolean;
  left: number;
  right: number;
  /** How high the Solution Explorer is, above the Properties. */
  tree: number;
  panel: number;
  breaks: Record<string, number[]>;
  /** What the schema explorer has shown last. */
  schema?: Place;
  theme: 'system' | Theme;
}

const KEY = 'xforge-studio.view';

export const loadStudioView = (): StudioView =>
  // At the first visit, the page has the theme that somebody has chosen in the playground.
  load(KEY, { tabs: [], expanded: [], explorer: false, left: 250, right: 320, tree: 270, panel: 220, breaks: {}, theme: loadView().theme });
export const saveStudioView = (view: StudioView): void => save(KEY, view);
