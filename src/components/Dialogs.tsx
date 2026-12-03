import { useEffect, useRef, useState } from 'react';

export type Ask =
  | { kind: 'text'; title: string; label: string; initial: string; confirm: string; resolve: (v: string | null) => void }
  | { kind: 'confirm'; title: string; body: string; confirm: string; resolve: (v: boolean) => void };

/** A small sheet that asks for a name, or asks "are you sure?". */
export function AskDialog({ ask, onDone }: { ask: Ask; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(ask.kind === 'text' ? ask.initial : '');
  const done = useRef(false);

  const finish = (ok: boolean) => {
    if (done.current) return;
    done.current = true;
    if (ask.kind === 'text') ask.resolve(ok && text.trim() ? text.trim() : null);
    else ask.resolve(ok);
    onDone();
  };

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    if (ask.kind === 'text') {
      const input = d?.querySelector('input');
      input?.focus();
      input?.select();
    }
  }, [ask.kind]);

  return (
    <dialog
      ref={ref}
      className="picker ask"
      aria-labelledby="ask-title"
      onClose={() => finish(false)}
      onClick={(e) => {
        if (e.target === ref.current) finish(false);
      }}
    >
      <form
        className="picker__inner ask__inner"
        onSubmit={(e) => {
          e.preventDefault();
          finish(true);
        }}
      >
        <h2 id="ask-title" className="picker__title">
          {ask.title}
        </h2>
        {ask.kind === 'text' ? (
          <label className="ask__field">
            <span>{ask.label}</span>
            <input type="text" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
          </label>
        ) : (
          <p className="ask__body">{ask.body}</p>
        )}
        <div className="ask__buttons">
          <button type="button" className="btn btn--ghost" onClick={() => finish(false)}>
            Cancel
          </button>
          <button type="submit" className="btn btn--ink" disabled={ask.kind === 'text' && !text.trim()}>
            {ask.confirm}
          </button>
        </div>
      </form>
    </dialog>
  );
}
