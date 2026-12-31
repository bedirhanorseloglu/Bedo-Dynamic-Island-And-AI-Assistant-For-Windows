import React, { useEffect, useState } from 'react';
import { appendReading } from '../performance/monitor.mjs';
import MonitorGrid from './performance/MonitorGrid';

export default function PerfMonitorTab() {
  const [reading, setReading] = useState(null);

  useEffect(() => {
    let timer;
    let generation = 0;
    const stop = () => {
      generation++;
      clearTimeout(timer);
    };
    const refresh = async () => {
      stop();
      if (document.hidden) return;
      const current = generation;
      try {
        const stats = await window.twocode?.getPerfMetrics?.();
        if (current === generation) {
          setReading(previous => stats ? appendReading(previous, stats) : null);
        }
      } catch {
        if (current === generation) setReading(null);
      }
      if (current === generation) timer = setTimeout(refresh, 1200);
    };
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return <MonitorGrid reading={reading} onOpen={key => window.twocode?.openTaskMgrPerf?.(key)} />;
}
