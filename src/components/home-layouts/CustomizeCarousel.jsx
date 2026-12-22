import React, { useEffect, useRef } from 'react';
import {
  HOME_LAYOUTS,
  getNeighborLayoutIndices,
  wrapHomeLayoutIndex,
} from '../../home-layouts/homeLayoutState.mjs';
import './home-layouts.css';

const VIRTUAL_WIDTH = 592;
const VIRTUAL_HEIGHT = 188;
const CENTER_SCALE = 324 / VIRTUAL_WIDTH;
const SIDE_SCALE = 212 / VIRTUAL_WIDTH;

function LiveLayoutSnapshot({ scale, children }) {
  const scaledW = Math.round(VIRTUAL_WIDTH * scale);
  const scaledH = Math.round(VIRTUAL_HEIGHT * scale);

  return (
    <div
      className="carousel-snapshot-frame"
      style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
      aria-hidden="true"
    >
      <div
        className="carousel-snapshot-canvas"
        style={{
          width: `${VIRTUAL_WIDTH}px`,
          height: `${VIRTUAL_HEIGHT}px`,
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default function CustomizeCarousel({
  homeLayoutIndex,
  onSelectIndex,
  onClose,
  onOpenClockCustomizer,
  now,
  renderDateTop,
  renderLayoutPreview,
  playTap,
  t,
}) {
  const wheelLockRef = useRef(0);
  const { prev, active, next } = getNeighborLayoutIndices(homeLayoutIndex, HOME_LAYOUTS.length);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        playTap?.();
        onSelectIndex((i) => wrapHomeLayoutIndex(i - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        playTap?.();
        onSelectIndex((i) => wrapHomeLayoutIndex(i + 1));
      } else if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onSelectIndex, playTap]);

  const handleWheel = (event) => {
    const nowMs = Date.now();
    if (nowMs - wheelLockRef.current < 220) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 12) return;
    wheelLockRef.current = nowMs;
    playTap?.();
    onSelectIndex((i) => wrapHomeLayoutIndex(i + (delta > 0 ? 1 : -1)));
  };

  return (
    <div className="customize-carousel-view" onWheel={handleWheel}>
      <div className="carousel-track-stage">
        {/* Dynamic Previous Neighbour (1:1 live snapshot) */}
        <div
          className="carousel-side-card left"
          onClick={() => {
            playTap?.();
            onSelectIndex(prev);
          }}
        >
          <LiveLayoutSnapshot scale={SIDE_SCALE}>
            {renderLayoutPreview(HOME_LAYOUTS[prev].id)}
          </LiveLayoutSnapshot>
        </div>

        {/* Active Center Preview (1:1 live snapshot) */}
        <div
          className="carousel-center-card"
          onClick={onClose}
        >
          <div className="cc-topbar">
            {renderDateTop(now, true)}
            <div className="cc-eyes">
              <i />
              <i />
            </div>
          </div>
          <LiveLayoutSnapshot scale={CENTER_SCALE}>
            {renderLayoutPreview(HOME_LAYOUTS[active].id)}
          </LiveLayoutSnapshot>
        </div>

        {/* Dynamic Next Neighbour (1:1 live snapshot) */}
        <div
          className="carousel-side-card right"
          onClick={() => {
            playTap?.();
            onSelectIndex(next);
          }}
        >
          <LiveLayoutSnapshot scale={SIDE_SCALE}>
            {renderLayoutPreview(HOME_LAYOUTS[next].id)}
          </LiveLayoutSnapshot>
        </div>
      </div>

      <div className="carousel-footer-bar">
        <strong className="carousel-layout-name">
          {t(`layout.${HOME_LAYOUTS[active].id}`)}
        </strong>
        <span className="carousel-layout-counter">
          {active + 1} / {HOME_LAYOUTS.length}
        </span>
        <button
          type="button"
          className="carousel-font-apps-btn"
          onClick={onOpenClockCustomizer}
        >
          {t('carousel.fontAndApps')}
        </button>
      </div>
    </div>
  );
}
