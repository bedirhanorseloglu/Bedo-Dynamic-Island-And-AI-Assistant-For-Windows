import { useLayoutEffect, useRef, useState } from 'react';
import { measuredToastHeight } from '../../notifications/notifToastSizing.mjs';

export function useToastHeight(estimate, visible) {
  const bodyRef = useRef(null);
  const [measurement, setMeasurement] = useState(null);

  useLayoutEffect(() => {
    const slot = bodyRef.current?.parentElement;
    if (!visible || !estimate.isExpanded || !slot) return;
    const style = getComputedStyle(slot.parentElement);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    // Layout pixels exclude the island scale and the entrance transform.
    const update = (size) => {
      const height = measuredToastHeight(size, padding, estimate.height);
      setMeasurement(height);
    };
    update(slot.offsetHeight);
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.height));
    observer.observe(slot);
    return () => observer.disconnect();
  }, [estimate, visible]);

  return {
    bodyRef,
    height: visible && estimate.isExpanded ? measurement ?? estimate.height : estimate.height,
  };
}
