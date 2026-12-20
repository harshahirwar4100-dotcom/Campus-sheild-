import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface ProgressRingProps {
  value: number; // 0..100
  size?: number;
  strokeWidth?: number;
  threshold?: number;
  label?: string;
}

export function ProgressRing({
  value,
  size = 164,
  strokeWidth = 12,
  threshold = 75,
  label = 'Attendance',
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const [displayNum, setDisplayNum] = useState(0);

  useEffect(() => {
    const start = displayNum;
    const diff = clamped - start;
    const duration = 650;
    const t0 = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayNum(start + diff * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clamped]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const ringColor =
    clamped >= 85 ? '#10B981' : clamped >= threshold ? '#4F46E5' : '#F59E0B';
  const statusText =
    clamped >= 85 ? 'On Track' : clamped >= threshold ? 'Good' : 'Below 75%';
  const statusClass =
    clamped >= 85
      ? 'text-emerald-600 dark:text-emerald-400'
      : clamped >= threshold
        ? 'text-indigo-600 dark:text-indigo-400'
        : 'text-amber-600 dark:text-amber-400';

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200/80 dark:text-slate-800"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums dark:text-white">
          {displayNum.toFixed(1)}%
        </span>
        <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{label}</span>
        <span className={`mt-0.5 text-[11px] font-semibold ${statusClass}`}>{statusText}</span>
      </div>
    </div>
  );
}

export function CountUpNumber({
  value,
  suffix = '',
  decimals = 0,
}: {
  value: number;
  suffix?: string;
  decimals?: number;
}) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const start = shown;
    const diff = value - start;
    const t0 = performance.now();
    const duration = 500;
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(start + diff * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <span className="tabular-nums">
      {decimals > 0 ? shown.toFixed(decimals) : Math.round(shown)}
      {suffix}
    </span>
  );
}
