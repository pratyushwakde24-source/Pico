import { motion } from 'framer-motion';

interface RadialGaugeProps {
  value: number; // 0 to 100
  label: string;
  unit?: string;
  displayValue: string;
  sublabel?: string;
  status: 'nominal' | 'warning' | 'critical';
  size?: number;
}

const STATUS_COLORS = {
  nominal: { stroke: '#10b981', text: 'text-emerald-400', label: 'Nominal' },
  warning: { stroke: '#f59e0b', text: 'text-amber-400', label: 'Marginal' },
  critical: { stroke: '#ef4444', text: 'text-red-400', label: 'Critical' },
};

export default function RadialGauge({
  value,
  label,
  unit,
  displayValue,
  sublabel,
  status,
  size = 104,
}: RadialGaugeProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // 270-degree arc
  const arcFraction = 0.75;
  const arcLength = circumference * arcFraction;
  const dashOffset = arcLength * (1 - clamped / 100);
  const palette = STATUS_COLORS[status];

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-[225deg]">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.14)"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={palette.stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="ow-tabular text-lg font-semibold leading-none text-slate-100">
            {displayValue}
          </span>
          {unit && (
            <span className="ow-tabular mt-1 text-[10px] text-slate-400">
              {unit}
            </span>
          )}
        </div>
      </div>
      <div className="mt-1 text-center">
        <div className="text-xs font-medium text-slate-200">{label}</div>
        <div className={`text-[11px] font-medium ${palette.text}`}>
          {palette.label}
          {sublabel ? <span className="text-slate-500"> · {sublabel}</span> : null}
        </div>
      </div>
    </div>
  );
}
