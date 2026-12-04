/**
 * A short log of button presses and player changes, shown on screen when the address ends in ?debug.
 * Used to see what headphones, media keys and the Spotify app actually send, on real hardware.
 */
export const DEBUG =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

export interface DebugLine {
  at: number;
  text: string;
}

const lines: DebugLine[] = [];
const listeners = new Set<() => void>();
const MAX = 200;

export function debugLog(text: string): void {
  if (!DEBUG) return;
  lines.push({ at: Date.now(), text });
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  // eslint-disable-next-line no-console
  console.debug('[broskify]', text);
  listeners.forEach((fn) => fn());
}

export function debugLines(): DebugLine[] {
  return lines.slice();
}

export function onDebug(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
