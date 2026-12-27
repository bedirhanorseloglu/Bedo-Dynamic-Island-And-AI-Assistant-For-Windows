import React, { useEffect, useState } from 'react';
import { Cpu, Flame, MemoryStick, Monitor } from 'lucide-react';
import { useI18n } from '../i18n';

const MAX_POINTS = 22;

function getTempToneClass(tempC) {
  if (tempC == null) return '';
  if (tempC >= 85) return 'is-temp-hot';
  if (tempC >= 75) return 'is-temp-warm';
  return '';
}

function TempValue({ tempC }) {
  if (tempC == null) return null;
  const tone = getTempToneClass(tempC);
  return <span className={`perf-temp ${tone}`.trim()}>{tempC}°C</span>;
}

function Sparkline({ data, color, id, muted = false, showLiveDot = true }) {
  const width = 120;
  const height = 28;
  const padTop = 3;
  const padBottom = 2;
  const usableHeight = height - padTop - padBottom;
  const points = data.length > 1 ? data : [0, data[0] ?? 0];
  const step = width / (points.length - 1);

  const rawCoords = points.map((v, i) => {
    const x = Math.round(i * step * 10) / 10;
    const clamped = Math.max(0, Math.min(100, v));
    const y = Math.round((height - padBottom - (clamped / 100) * usableHeight) * 10) / 10;
    return { x, y };
  });

  const polyline = rawCoords.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `0,${height} ${polyline} ${width},${height}`;
  const midY = Math.round((height - padBottom - 0.5 * usableHeight) * 10) / 10;
  const last = rawCoords[rawCoords.length - 1];
  const lastTopPct = Math.round((last.y / height) * 1000) / 10;

  return (
    <div className={`perf-sparkline-wrap ${muted ? 'is-muted' : ''}`}>
      <svg className="perf-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={muted ? '0.1' : '0.32'} />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <line
          className="perf-spark-guide"
          x1="0"
          y1={midY}
          x2={width}
          y2={midY}
          strokeWidth="0.75"
          strokeDasharray="2.5 3"
        />
        <polygon points={area} fill={`url(#${id})`} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={muted ? '1.25' : '1.75'}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={muted ? '3 3' : undefined}
          points={polyline}
        />
      </svg>
      {showLiveDot && !muted && (
        <span
          className="perf-live-dot"
          style={{
            top: `${lastTopPct}%`,
            backgroundColor: color,
            color,
          }}
        />
      )}
    </div>
  );
}

export default function PerfMonitorTab() {
  const { t } = useI18n();
  const [stats, setStats] = useState({
    cpuPct: 0,
    cpuGHz: 0,
    ramUsedGB: 0,
    ramTotalGB: 0,
    ramPct: 0,
    igpuPct: 0,
    tempC: null,
    dgpuActive: false,
    dgpuSleeping: false,
    dgpuPct: 0,
    dgpuTemp: null,
    dgpuVram: '',
  });

  const [history, setHistory] = useState({
    cpu: [0, 0],
    ram: [0, 0],
    igpu: [0, 0],
    dgpu: [0, 0],
  });

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const next = await window.twocode?.getPerfMetrics?.();
        if (!alive || !next) return;
        setStats(next);
        setHistory((prev) => ({
          cpu: [...prev.cpu.slice(-(MAX_POINTS - 1)), next.cpuPct ?? 0],
          ram: [...prev.ram.slice(-(MAX_POINTS - 1)), next.ramPct ?? 0],
          igpu: [...prev.igpu.slice(-(MAX_POINTS - 1)), next.igpuPct ?? 0],
          dgpu: [...prev.dgpu.slice(-(MAX_POINTS - 1)), next.dgpuActive ? (next.dgpuPct ?? 0) : 0],
        }));
      } catch {}
    };
    pull();
    const timer = setInterval(pull, 1200);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const openSection = (section) => {
    window.twocode?.openTaskMgrPerf?.(section);
  };

  return (
    <div className="perf-tab-view">
      <div className="perf-grid">
        <div
          className="perf-card perf-cpu is-clickable"
          onClick={() => openSection('cpu')}
          title={t('perf.openCpu')}
        >
          <div className="perf-card-head">
            <span className="perf-label"><Cpu size={12} /> CPU</span>
            <span className="perf-sub mono">
              {stats.cpuGHz ? `${stats.cpuGHz.toFixed(2)} GHz` : '—'}
              {stats.tempC != null && (
                <>
                  {' • '}
                  <TempValue tempC={stats.tempC} />
                </>
              )}
            </span>
          </div>
          <div className="perf-value mono">{stats.cpuPct}%</div>
          <Sparkline data={history.cpu} color="#38bdf8" id="perfGradCpu" />
        </div>

        <div
          className="perf-card perf-ram is-clickable"
          onClick={() => openSection('ram')}
          title={t('perf.openRam')}
        >
          <div className="perf-card-head">
            <span className="perf-label"><MemoryStick size={12} /> RAM</span>
            <span className="perf-sub mono">{stats.ramUsedGB}/{stats.ramTotalGB} GB</span>
          </div>
          <div className="perf-value mono">{stats.ramPct}%</div>
          <Sparkline data={history.ram} color="#a78bfa" id="perfGradRam" />
        </div>

        <div
          className="perf-card perf-gpu is-clickable"
          onClick={() => openSection('igpu')}
          title={t('perf.openIgpu')}
        >
          <div className="perf-card-head">
            <span className="perf-label"><Monitor size={12} /> iGPU</span>
            <span className="perf-sub mono">
              610M
              {stats.tempC != null && (
                <>
                  {' • '}
                  <TempValue tempC={stats.tempC} />
                </>
              )}
            </span>
          </div>
          <div className="perf-value mono">{stats.igpuPct}%</div>
          <Sparkline data={history.igpu} color="#f472b6" id="perfGradGpu" />
        </div>

        <div
          className={`perf-card perf-dgpu is-clickable ${stats.dgpuActive ? 'is-active' : stats.dgpuSleeping ? 'is-sleeping' : 'is-eco'}`}
          onClick={() => openSection('dgpu')}
          title={t('perf.openDgpu')}
        >
          <div className="perf-card-head">
            <span className="perf-label"><Flame size={12} /> dGPU</span>
            <span className="perf-sub mono">
              {stats.dgpuActive
                ? (
                  <>
                    {stats.dgpuTemp != null && <TempValue tempC={stats.dgpuTemp} />}
                    {stats.dgpuTemp != null && stats.dgpuVram ? ' • ' : ''}
                    {stats.dgpuVram || ''}
                  </>
                )
                : stats.dgpuSleeping
                ? t('perf.sleepSub')
                : t('perf.eco')}
            </span>
          </div>
          <div className="perf-value mono">
            {stats.dgpuActive ? `${stats.dgpuPct}%` : stats.dgpuSleeping ? t('perf.sleeping') : t('perf.off')}
          </div>
          <Sparkline
            data={history.dgpu}
            color={stats.dgpuActive ? '#fb923c' : stats.dgpuSleeping ? '#818cf8' : '#52525b'}
            id="perfGradDgpu"
            muted={!stats.dgpuActive}
            showLiveDot={stats.dgpuActive}
          />
        </div>
      </div>
    </div>
  );
}
