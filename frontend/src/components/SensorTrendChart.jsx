import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../context/ThemeContext';

const METRIC_CONFIG = {
  temperature: {
    label: 'Temperature',
    unit: '°C',
    color: '#f59e0b',
    thresholdKey: 'tempWarn',
    thresholdLabel: 'Warn Limit',
  },
  vibration: {
    label: 'Vibration RMS',
    unit: 'mm/s',
    color: '#06b6d4',
    thresholdKey: 'vibWarn',
    thresholdLabel: 'ISO Warn',
  },
  pressure: {
    label: 'Pressure',
    unit: 'bar',
    color: '#3b82f6',
    thresholdKey: 'pressMax',
    thresholdLabel: 'Upper Bound',
  },
  rotationalSpeed: {
    label: 'Rotational Speed',
    unit: 'RPM',
    color: '#10b981',
    thresholdKey: 'rpmNominal',
    thresholdLabel: 'Nominal RPM',
  },
};

export default function SensorTrendChart({ machine, metric = 'temperature', height = 270 }) {
  const { isDark } = useTheme();
  const cfg = METRIC_CONFIG[metric] || METRIC_CONFIG.temperature;
  const thresholdValue = machine?.thresholds?.[cfg.thresholdKey];
  const gradientId = `grad-${metric}-${machine?.id || 'default'}`;

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={machine?.history || []} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={cfg.color} stopOpacity={0.35} />
              <stop offset="95%" stopColor={cfg.color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis
            dataKey="time"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={{ stroke: gridStroke }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? '#0f172a' : '#ffffff',
              borderColor: isDark ? '#334155' : '#cbd5e1',
              borderRadius: '0.75rem',
              fontSize: '12px',
              color: isDark ? '#f8fafc' : '#0f172a',
            }}
            formatter={(val) => [`${val} ${cfg.unit}`, cfg.label]}
          />
          {thresholdValue !== undefined && (
            <ReferenceLine
              y={thresholdValue}
              stroke="#ef4444"
              strokeDasharray="4 4"
              label={{
                value: `${cfg.thresholdLabel}: ${thresholdValue}`,
                position: 'insideTopRight',
                fill: '#ef4444',
                fontSize: 10,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey={metric}
            stroke={cfg.color}
            strokeWidth={2.2}
            fillOpacity={1}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
