import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readerHeight, revealOffset } from '../../notifications/previewBounds.mjs';

export function useHistoryPreview() {
  const [detail, setDetail] = useState(null);
  const timer = useRef(null);

  function hide() {
    clearTimeout(timer.current);
    setDetail(null);
  }

  useEffect(() => {
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('resize', hide);
      clearTimeout(timer.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!detail) return;
    const { row, list, text } = detail;
    // Follow the growing row in unscaled layout coordinates, not the desktop viewport.
    const observer = new ResizeObserver(() => {
      const delta = revealOffset(row.offsetTop, row.offsetHeight, list.scrollTop, list.clientHeight);
      if (delta) list.scrollTop += delta;
    });
    observer.observe(row);
    return () => {
      observer.disconnect();
      text.scrollTop = 0;
    };
  }, [detail]);

  function enter(event, id) {
    const row = event.currentTarget.closest('.notif-card');
    clearTimeout(timer.current);
    if (detail?.row === row) return;
    setDetail(null);
    timer.current = setTimeout(() => {
      if (!row.isConnected) return;
      const text = row.querySelector('.notif-card-body');
      if (!text || (text.scrollWidth <= text.clientWidth && !text.textContent.includes('\n'))) return;
      const list = row.closest('.notification-history-list');
      const panel = list.closest('.notification-history-panel');
      const header = panel.querySelector('.notification-history-header');
      const height = readerHeight(panel.offsetParent.clientHeight, header.offsetHeight,
        row.offsetHeight - text.offsetHeight);
      setDetail({ id, row, list, text, height });
    }, 450);
  }

  function scroll(event) {
    if (!detail || !detail.row.contains(event.currentTarget)) return;
    const el = detail.text;
    const distance = { ArrowDown: 18, ArrowUp: -18, PageDown: el.clientHeight,
      PageUp: -el.clientHeight, Home: -el.scrollHeight, End: el.scrollHeight }[event.key];
    if (distance === undefined) return;
    event.preventDefault();
    el.scrollTop += distance;
  }

  return { detail, enter, hide, scroll };
}
