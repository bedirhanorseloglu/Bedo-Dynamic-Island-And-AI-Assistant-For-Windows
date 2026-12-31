import React, { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { Cpu, MemoryStick, Monitor, Gpu, Moon, Leaf, ArrowUpRight } from 'lucide-react';
import { useI18n } from '../../i18n';
import { trendFrames, trendPath } from '../../performance/monitor.mjs';
import './monitor.css';

function Trend({ samples }) {
  const id = useId();
  const path = useMemo(() => trendPath(samples), [samples]);
  const previous = useRef(null);
  const line = useRef(null);
  const area = useRef(null);
  useLayoutEffect(() => {
    const frames = trendFrames(previous.current, path);
    previous.current = path;
    if (!frames || document.hidden || !line.current?.animate) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;
    const animations = [line, area].map((ref, index) =>
      ref.current.animate((index ? frames.area : frames.line).map(d => ({ d: `path("${d}")` })),
        { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' }));
    const cancel = () => animations.forEach(animation => animation.cancel());
    document.addEventListener('visibilitychange', cancel);
    reduced.addEventListener('change', cancel);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', cancel);
      reduced.removeEventListener('change', cancel);
    };
  }, [path]);
  if (!path) return null;
  return (
    <span className="monitor-trend" aria-hidden="true">
      <svg viewBox="0 0 105 28" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x2="0" y2="28">
            <stop stopColor="currentColor" stopOpacity=".32" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
          </linearGradient>
        </defs>
        <path d="M0 25H105" stroke="currentColor" strokeOpacity=".17" />
        <path ref={area} d={path.area} fill={`url(#${id})`} />
        <path ref={line} d={path.line} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <span style={{ top: `${path.end / 28 * 100}%` }} />
    </span>
  );
}

function Percentage({ samples }) {
  const value = samples.at(-1);
  const previous = samples.at(-2);
  const digits = String(value);
  return (
    <>
      {Array.from(digits, (digit, index) => {
        const place = digits.length - index;
        const changed = previous != null && String(previous).at(-place) !== digit;
        return <span key={`${place}-${digit}`} className={changed ? 'monitor-digit' : undefined}
          data-direction={value < previous ? 'down' : 'up'}>{digit}</span>;
      })}
      <small>%</small>
    </>
  );
}

function Temperature({ value }) {
  if (!Number.isFinite(value)) return null;
  return <span className={value >= 85 ? 'monitor-hot' : value >= 75 ? 'monitor-warm' : ''}>{value}°C</span>;
}

function Metric({ name, label, icon: Icon, samples, action, onOpen, status, children }) {
  const value = samples?.at(-1);
  return (
    <button type="button" className={`monitor-card monitor-${name}`} title={action}
      aria-description={action} onClick={() => onOpen(name)} data-inactive={!!status}>
      <span className="monitor-gauge" aria-hidden="true">
        {value != null && (
          <svg className="monitor-ring" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="21" pathLength="100" />
            <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray="100 101"
              strokeDashoffset={100 - value} strokeLinecap={value ? 'round' : 'butt'} />
          </svg>
        )}
        <Icon size={19} />
      </span>
      <span className="monitor-reading">
        <span>{label}</span>
        <strong>{status || (value == null ? '—' : <Percentage samples={samples} />)}</strong>
      </span>
      <span className="monitor-detail">
        <span>{children}</span>
        {!status && <Trend samples={samples} />}
      </span>
      <ArrowUpRight className="monitor-open" size={13} aria-hidden="true" />
    </button>
  );
}

export default function MonitorGrid({ reading, onOpen }) {
  const { t } = useI18n();
  const { stats = {}, history = {} } = reading ?? {};
  const inactive = reading && !stats.dgpuActive;
  const asleep = stats.dgpuSleeping;
  return (
    <div className="monitor-grid">
      <Metric name="cpu" label="CPU" icon={Cpu} samples={history.cpu} action={t('perf.openCpu')} onOpen={onOpen}>
        {stats.cpuGHz > 0 && <span>{stats.cpuGHz.toFixed(2)} GHz</span>}
        <Temperature value={stats.tempC} />
      </Metric>
      <Metric name="ram" label="RAM" icon={MemoryStick} samples={history.ram} action={t('perf.openRam')} onOpen={onOpen}>
        {stats.ramTotalGB > 0 && <span>{stats.ramUsedGB} / {stats.ramTotalGB} GB</span>}
      </Metric>
      <Metric name="igpu" label="iGPU" icon={Monitor} samples={history.igpu} action={t('perf.openIgpu')} onOpen={onOpen}>
        {t('perf.integrated')}
      </Metric>
      <Metric name="dgpu" label="dGPU" icon={inactive ? (asleep ? Moon : Leaf) : Gpu}
        samples={history.dgpu} action={t('perf.openDgpu')} onOpen={onOpen}
        status={inactive && t(asleep ? 'perf.sleeping' : 'perf.off')}>
        {inactive ? (asleep ? t('perf.dedicated') : t('perf.eco')) : (
          <>
            {stats.dgpuVram && <span>{stats.dgpuVram}</span>}
            <Temperature value={stats.dgpuTemp} />
          </>
        )}
      </Metric>
    </div>
  );
}
