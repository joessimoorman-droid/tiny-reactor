import type { ReactNode } from 'react';

export function ScreenFrame({ title, onBack, aside, children }: { title: string; onBack: () => void; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="screen">
      <header className="screen-head">
        <button type="button" className="btn ghost" onClick={onBack} data-action="back">
          ← Back
        </button>
        <h1>{title}</h1>
        <div className="screen-aside">{aside}</div>
      </header>
      <div className="screen-body">{children}</div>
    </div>
  );
}
