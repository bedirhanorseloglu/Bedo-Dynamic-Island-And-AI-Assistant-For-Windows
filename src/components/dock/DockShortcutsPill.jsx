import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon.jsx';
import {
  DOCK_LAYOUT_METRICS,
  computeDockPillAvailableWidth,
  computeDockTabsWorstCaseWidth,
  resolveDockShortcutsLayout,
} from '../../dock/dockShortcutsPolicy.mjs';
import './dock-shortcuts.css';

export default function DockShortcutsPill({
  shortcuts = [],
  setShortcuts,
  dockRef,
  navTabCount = DOCK_LAYOUT_METRICS.navTabCount,
  onPersistShortcuts,
  onOpenApp,
  onAddShortcut,
  addTooltip,
}) {
  const [hoverAddApp, setHoverAddApp] = useState(false);
  const [draggingShortcutId, setDraggingShortcutId] = useState(null);
  const [dockWidth, setDockWidth] = useState(DOCK_LAYOUT_METRICS.dockInnerWidth);
  const shortcutDragRef = useRef({ id: null, startX: 0, startY: 0, moved: false });
  const suppressShortcutClickRef = useRef(false);
  const cleanupDragRef = useRef(null);
  const suppressClickTimerRef = useRef(null);

  useEffect(() => {
    const el = dockRef?.current;
    if (!el) return undefined;

    const measure = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setDockWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dockRef]);

  useEffect(() => {
    return () => {
      if (cleanupDragRef.current) {
        cleanupDragRef.current();
        cleanupDragRef.current = null;
      }
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
    };
  }, []);

  const availableWidth = useMemo(() => {
    const reservedTabsWidth = computeDockTabsWorstCaseWidth({
      ...DOCK_LAYOUT_METRICS,
      navTabCount,
    });
    return computeDockPillAvailableWidth({
      dockWidth,
      reservedTabsWidth,
      dockGap: DOCK_LAYOUT_METRICS.dockGap,
    });
  }, [dockWidth, navTabCount]);

  const { visibleShortcuts, isFull, showAddButton } = useMemo(
    () => resolveDockShortcutsLayout({ shortcuts, availableWidth }),
    [shortcuts, availableWidth]
  );

  useEffect(() => {
    if (!showAddButton && hoverAddApp) {
      setHoverAddApp(false);
    }
  }, [showAddButton, hoverAddApp]);

  const pillClassName = [
    'dock-shortcuts-pill',
    draggingShortcutId ? 'is-reordering' : '',
    isFull ? 'is-full' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={pillClassName}>
      {visibleShortcuts.map((sc) => (
        <button
          key={sc.id}
          type="button"
          draggable={false}
          data-shortcut-id={sc.id}
          className={`shortcut-brand-btn ${draggingShortcutId === sc.id ? 'is-dragging' : ''}`}
          title={draggingShortcutId ? undefined : sc.name}
          style={{ WebkitUserDrag: 'none', userSelect: 'none', touchAction: 'none' }}
          onDragStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || shortcuts.length < 2) return;
            e.preventDefault();
            if (cleanupDragRef.current) {
              cleanupDragRef.current();
              cleanupDragRef.current = null;
            }
            const dragState = { id: sc.id, startX: e.clientX, startY: e.clientY, moved: false };
            shortcutDragRef.current = dragState;
            const onMove = (moveEv) => {
              if (!dragState.moved) {
                if (
                  Math.hypot(moveEv.clientX - dragState.startX, moveEv.clientY - dragState.startY) <
                  5
                ) {
                  return;
                }
                dragState.moved = true;
                setDraggingShortcutId(dragState.id);
              }
              const els = document.elementsFromPoint(moveEv.clientX, moveEv.clientY);
              const targetBtn = els
                .map((el) => (el instanceof HTMLElement ? el.closest('[data-shortcut-id]') : null))
                .find(Boolean);
              const targetId = targetBtn?.dataset?.shortcutId;
              if (targetId && targetId !== String(dragState.id)) {
                setShortcuts?.((prev) => {
                  const fromIdx = prev.findIndex((item) => String(item.id) === String(dragState.id));
                  const toIdx = prev.findIndex((item) => String(item.id) === String(targetId));
                  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
                  const next = [...prev];
                  const [movedItem] = next.splice(fromIdx, 1);
                  next.splice(toIdx, 0, movedItem);
                  return next;
                });
              }
            };
            const detachListeners = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onUp);
              cleanupDragRef.current = null;
            };
            const onUp = () => {
              detachListeners();
              setDraggingShortcutId(null);
              if (dragState.moved) {
                suppressShortcutClickRef.current = true;
                if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
                suppressClickTimerRef.current = setTimeout(() => {
                  suppressShortcutClickRef.current = false;
                  suppressClickTimerRef.current = null;
                }, 120);
                setShortcuts?.((latest) => {
                  onPersistShortcuts?.(latest);
                  return latest;
                });
              }
              shortcutDragRef.current.id = null;
            };
            cleanupDragRef.current = detachListeners;
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
          }}
          onClick={() => {
            if (suppressShortcutClickRef.current) return;
            onOpenApp?.(sc);
          }}
        >
          <span style={{ pointerEvents: 'none', display: 'inline-flex', WebkitUserDrag: 'none' }}>
            <RealAppIcon sc={sc} size={15} />
          </span>
        </button>
      ))}
      {showAddButton && (
        <div
          className="shortcut-plus-wrap"
          onMouseEnter={() => setHoverAddApp(true)}
          onMouseLeave={() => setHoverAddApp(false)}
        >
          {hoverAddApp && <div className="dock-add-tooltip">{addTooltip}</div>}
          <button
            type="button"
            className="shortcut-plus-btn"
            onClick={onAddShortcut}
          >
            <Plus size={14} strokeWidth={2.2} />
          </button>
        </div>
      )}
    </div>
  );
}
