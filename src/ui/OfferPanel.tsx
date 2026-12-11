/**
 * Between-stage core pick. Cards can be dragged onto a slot (pointer events: mouse, pen and touch)
 * or tapped to select and then placed by tapping a slot. Tapping the selected card again installs
 * it in the first empty slot. Replacing a different core needs a confirming second tap.
 * No forecasts: cards and slots show rules and current state only.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CORES, applyPlacement, canReroll, cycleTarget, firstEmptySlot, placementFor, type RunState } from '../game';
import { formatNumber } from './format';
import { Icon } from './icons';
import { SetBonuses } from './SetBonuses';
import { CategoryChip, CoreBadge, Slots, type SlotTarget } from './Slots';

interface OfferPanelProps {
  run: RunState;
  /** Bumped on reroll so the cards replay their reveal. */
  dealt: number;
  onChoose: (index: number, slot?: number) => void;
  onSkip: () => void;
  onReroll: () => void;
}

interface DragState {
  index: number;
  x: number;
  y: number;
  hover: number | null;
}

const DRAG_THRESHOLD = 8;

function slotAt(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const t = (el as HTMLElement).closest?.('[data-drop-slot]');
    if (t) return Number((t as HTMLElement).dataset.dropSlot);
  }
  return null;
}

export function OfferPanel({ run, dealt, onChoose, onSkip, onReroll }: OfferPanelProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const pointer = useRef<{ index: number; id: number; sx: number; sy: number; active: boolean } | null>(null);
  const suppressClick = useRef(false);
  const runRef = useRef(run);
  runRef.current = run;

  // A new offer (reroll) clears the selection.
  useEffect(() => {
    setSelected(null);
    setConfirm(null);
  }, [dealt, run.offer.join()]);

  // Hide hover tooltips while dragging so they never cover the drop targets.
  useEffect(() => {
    document.body.classList.toggle('dragging-core', drag !== null);
    return () => document.body.classList.remove('dragging-core');
  }, [drag !== null]);

  const empty = firstEmptySlot(run);
  const active = drag?.index ?? selected;
  const activeId = active !== null ? run.offer[active] : null;
  const targets: SlotTarget[] | null =
    activeId !== null && activeId !== undefined
      ? run.slots.map((_, i) => {
          const placement = placementFor(run.slots, activeId, i);
          const toLevel = placement === 'maxed' ? 0 : applyPlacement(run.slots, activeId, i, run.perks)[i]!.level;
          return { placement, toLevel };
        })
      : null;

  /** Places card `index` on `slot` (replace asks for confirmation first). */
  const place = useCallback(
    (index: number, slot: number, confirmed = false) => {
      const s = runRef.current;
      const id = s.offer[index];
      if (!id) return;
      const p = placementFor(s.slots, id, slot);
      if (p === 'maxed') {
        setSelected(index);
        return;
      }
      if (p === 'replace' && !confirmed) {
        setSelected(index);
        setConfirm(slot);
        return;
      }
      setSelected(null);
      setConfirm(null);
      onChoose(index, slot);
    },
    [onChoose],
  );

  const tapCard = useCallback(
    (i: number) => {
      const s = runRef.current;
      if (!s.offer[i]) return;
      setConfirm(null);
      if (selected === i) {
        const e = firstEmptySlot(s);
        if (e >= 0) {
          setSelected(null);
          onChoose(i);
        }
        return;
      }
      setSelected(i);
    },
    [selected, onChoose],
  );

  const tapSlot = (slot: number) => {
    if (selected === null) return;
    place(selected, slot, confirm === slot);
  };

  // Pointer drag (window listeners so the drag survives leaving the card).
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = pointer.current;
      if (!p || e.pointerId !== p.id) return;
      if (!p.active) {
        if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < DRAG_THRESHOLD) return;
        p.active = true;
        setConfirm(null);
      }
      e.preventDefault();
      setDrag({ index: p.index, x: e.clientX, y: e.clientY, hover: slotAt(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      const p = pointer.current;
      if (!p || e.pointerId !== p.id) return;
      pointer.current = null;
      if (!p.active) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      setDrag(null);
      const slot = slotAt(e.clientX, e.clientY);
      if (slot !== null) place(p.index, slot);
      else setSelected(p.index);
    };
    const cancel = (e: PointerEvent) => {
      if (pointer.current?.id !== e.pointerId) return;
      pointer.current = null;
      setDrag(null);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [place]);

  // Keyboard: 1-4 select a card (again: install in an empty slot), Esc back, S skip, R reroll.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= runRef.current.offer.length) tapCard(n - 1);
      else if (e.key === 'Escape') {
        if (confirm !== null) setConfirm(null);
        else setSelected(null);
      } else if (e.key === 's' || e.key === 'S') onSkip();
      else if (e.key === 'r' || e.key === 'R') onReroll();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tapCard, confirm, onSkip, onReroll]);

  const last = run.history[run.history.length - 1];
  const nextStage = run.cycle + 1;
  const selectedId = selected !== null ? run.offer[selected] : null;
  let help = 'Drag a core onto a slot, or tap a core and then a slot.';
  if (drag && activeId) {
    help = `Drop ${CORES[activeId].name} on a slot: green upgrades, blue installs, amber replaces.`;
  } else if (selectedId) {
    const name = CORES[selectedId].name;
    if (confirm !== null) help = `Replace ${CORES[run.slots[confirm]!.id].name} with ${name}? Tap the slot again to confirm.`;
    else if (empty >= 0) help = `Tap a slot for ${name}, or tap the card again to install it in an empty slot.`;
    else help = `Tap a slot for ${name}: a matching core is upgraded, a different one replaced.`;
  }

  return (
    <div className={`offer ${drag ? 'is-dragging' : ''}`} role="dialog" aria-modal="true" aria-labelledby="offer-title">
      <header className="offer-head">
        <p className="eyebrow">
          {last ? `Stage ${last.cycle} powered · ${formatNumber(last.energy)} / ${formatNumber(last.target)}` : 'Endless mode'}
        </p>
        <h2 id="offer-title">Choose a core</h2>
        <p className="offer-next">
          Next: stage {nextStage}
          {run.endless ? ' · endless' : ''} · demand <strong>{formatNumber(cycleTarget(nextStage))}</strong>
        </p>
      </header>

      <div className={`cards n-${run.offer.length}`} key={dealt}>
        {run.offer.map((id, i) => {
          const m = CORES[id];
          const copies = run.slots.filter((s) => s?.id === id);
          const isSel = selected === i;
          return (
            <div
              key={`${id}-${i}`}
              className={`card r-${m.rarity} c-${m.category} ${isSel ? 'selected' : ''} ${drag?.index === i ? 'dragging' : ''}`}
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <button
                type="button"
                className="card-main"
                data-card={i}
                aria-pressed={isSel}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  pointer.current = { index: i, id: e.pointerId, sx: e.clientX, sy: e.clientY, active: false };
                }}
                onClick={() => {
                  if (suppressClick.current) return;
                  tapCard(i);
                }}
              >
                <span className="card-key" aria-hidden="true">
                  {i + 1}
                </span>
                <span className={`rarity-tag r-${m.rarity}`}>{m.rarity}</span>
                <CoreBadge id={id} size={34} />
                <span className="card-name">{m.name}</span>
                <CategoryChip category={m.category} />
                <span className="card-desc">{m.description}</span>
                <span className="card-rule">{m.tooltip.startsWith(m.description) ? m.tooltip.slice(m.description.length).trim() : m.tooltip}</span>
                <span className="card-owned">
                  {copies.length === 0 ? (
                    'Not installed'
                  ) : (
                    <>
                      <Icon name="upgrade" size={12} /> Installed: {copies.map((c) => `Lv ${c!.level}`).join(', ')}
                    </>
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      <section className="offer-board" aria-label="Reactor slots">
        <p className={`offer-help ${confirm !== null ? 'warn' : ''}`} role="status">
          {help}
        </p>
        <div className="offer-slots">
          <Slots
            slots={run.slots}
            mode="place"
            targets={targets}
            hover={drag?.hover ?? null}
            confirm={confirm}
            onSlot={tapSlot}
            compact
          />
        </div>
        <SetBonuses run={run} variant="row" />
      </section>

      <footer className="offer-actions">
        {selected !== null && (
          <button
            type="button"
            className="btn ghost"
            data-action="cancel-select"
            onClick={() => {
              setSelected(null);
              setConfirm(null);
            }}
          >
            Cancel <kbd>Esc</kbd>
          </button>
        )}
        <button type="button" className="btn ghost" data-action="skip" onClick={onSkip}>
          Skip <kbd>S</kbd>
        </button>
        {canReroll(run) && (
          <button type="button" className="btn ghost" data-action="reroll" onClick={onReroll}>
            <Icon name="reroll" size={16} /> Reroll ({run.rerollsLeft + run.freeRerolls}) <kbd>R</kbd>
          </button>
        )}
      </footer>

      {drag &&
        activeId &&
        createPortal(
          <div className={`drag-ghost r-${CORES[activeId].rarity}`} style={{ left: drag.x, top: drag.y }} aria-hidden="true">
            <CoreBadge id={activeId} size={26} />
            <span>{CORES[activeId].name}</span>
          </div>,
          document.body,
        )}
    </div>
  );
}
