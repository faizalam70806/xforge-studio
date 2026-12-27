// What the page looks like: open tabs, open folders, sizes, theme. Only this browser needs it.
// The page can be open twice. Then each browser tab keeps its own look, and a new one starts with the look saved last.

export type Theme = 'light' | 'dark' | 'red' | 'navy';

export interface ViewState {
  tabs: string[];
  active?: string;
  expanded: string[];
  sidebar: number;
  panel: number;
  /** The lines with a breakpoint, by file. */
  breaks: Record<string, number[]>;
  /** system: light or dark, as the computer has it, until somebody chooses. */
  theme: 'system' | Theme;
}

const KEY = 'xpp-playground.view';
const FIRST: ViewState = { tabs: [], expanded: [], sidebar: 264, panel: 240, breaks: {}, theme: 'system' };

/** Studio keeps the look of its page in the same way, under another key. */
export function load<T extends object>(key: string, first: T): T {
  try {
    return { ...first, ...(JSON.parse(sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? '{}') as Partial<T>) };
  } catch {
    return { ...first };
  }
}

export function save(key: string, state: object): void {
  try {
    const text = JSON.stringify(state);
    sessionStorage.setItem(key, text);
    localStorage.setItem(key, text);
  } catch {
    // Without storage the page starts with its standard look next time.
  }
}

export const loadView = (): ViewState => load(KEY, FIRST);
export const saveView = (view: ViewState): void => save(KEY, view);
