/**
 * Tooltip that works with mouse hover, keyboard focus and touch taps. The bubble is rendered in a
 * portal with fixed positioning, clamped to the viewport, so it is never clipped by panels.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface TipProps {
  content: ReactNode;
  children: ReactNode;
  className?: string;
  /** When false, clicks are left to the child (e.g. slot selection); hover still shows the tip. */
  tapToggle?: boolean;
}

const MARGIN = 8;

/** Touch input also produces emulated mouse hovers; ignore hovers right after a touch. */
let lastTouch = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => e.pointerType !== 'mouse' && (lastTouch = performance.now()), true);
}
const recentTouch = () => performance.now() - lastTouch < 1000;

export function Tip({ content, children, className, tapToggle = true }: TipProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<null | 'hover' | 'pinned'>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) {
      setPos(null);
      return;
    }
    const a = anchor.current.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const below = a.top - b.height - MARGIN < MARGIN;
    const left = Math.min(Math.max(MARGIN, a.left + a.width / 2 - b.width / 2), vw - b.width - MARGIN);
    const top = below ? a.bottom + MARGIN : a.top - b.height - MARGIN;
    setPos({ left, top, below });
  }, [open, content]);

  useEffect(() => {
    if (open !== 'pinned') return;
    const close = (e: PointerEvent) => {
      if (!anchor.current?.contains(e.target as Node)) setOpen(null);
    };
    const hide = () => setOpen(null);
    document.addEventListener('pointerdown', close);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  return (
    <div
      ref={anchor}
      className={className}
      onPointerEnter={(e) => e.pointerType === 'mouse' && !recentTouch() && setOpen((o) => o ?? 'hover')}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen((o) => (o === 'hover' ? null : o))}
      // Keyboard focus only: a tap also focuses the button, which must not pop a tooltip over drop targets.
      onFocus={(e) => (e.target as HTMLElement).matches?.(':focus-visible') && setOpen((o) => o ?? 'hover')}
      onBlur={() => setOpen((o) => (o === 'hover' ? null : o))}
      onClick={() => tapToggle && setOpen((o) => (o === 'pinned' ? null : 'pinned'))}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={bubble}
            role="tooltip"
            className={`tip ${pos?.below ? 'tip-below' : ''}`}
            style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
          >
            {content}
          </div>,
          document.body,
        )}
    </div>
  );
}
