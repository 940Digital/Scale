import { useEffect, useState } from 'react';
import { DEBUG, debugLines, onDebug } from '../player/debugLog';

function clock(at: number): string {
  const d = new Date(at);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Only with ?debug in the address: the latest presses and player changes, newest at the top. */
export function DebugPanel() {
  const [lines, setLines] = useState(debugLines);
  const [open, setOpen] = useState(true);
  useEffect(() => onDebug(() => setLines(debugLines())), []);
  if (!DEBUG) return null;
  return (
    <div className={`debug-panel${open ? '' : ' debug-panel--closed'}`}>
      <div className="debug-panel__bar">
        <strong>Button log · build {__BUILD__}</strong>
        <button
          type="button"
          onClick={() => {
            const text = [`build ${__BUILD__}`, ...debugLines()
              .map((l) => `${clock(l.at)} ${l.text}`)]
              .join('\n');
            void navigator.clipboard?.writeText(text).catch(() => {});
          }}
        >
          Copy
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide' : 'Show'}
        </button>
      </div>
      {open && (
        <ol className="debug-panel__list">
          {lines
            .slice()
            .reverse()
            .map((l, i) => (
              <li key={`${l.at}-${i}`}>
                <span>{clock(l.at)}</span> {l.text}
              </li>
            ))}
        </ol>
      )}
    </div>
  );
}
