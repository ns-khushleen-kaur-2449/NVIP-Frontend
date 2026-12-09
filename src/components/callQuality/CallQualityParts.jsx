/** Call Quality page: the leaderboard, trend chart, score badges and column filter. */
import { Trophy, Phone, TrendingUp, ChevronUp, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip } from 'recharts';
import { RANK_LABELS, RANK_MEDALS, nameInitials, scoreColor, scoreStatus, scoreTextColor } from './callQualityUtils';

export function Leaderboard({ performers, open, onOpenChange }) {
  if (!performers.length) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
      <div className="flex items-center gap-2 mb-5">
        <Trophy className="w-4 h-4 text-[#1D9E75]" />
        <span className="font-medium text-base text-[#1A1A1A]">Top Performers</span>
        <span className="text-xs text-[#6B6B67]">— by average overall score</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
        {performers.map((p, i) => (
          <div
            key={p.name}
            className="relative rounded-xl border-[0.5px] border-[#E5E5E3] bg-card p-5 flex flex-col gap-4 transition-all duration-200"
          >
            {/* Medal — 40px circle, top-right */}
            <div className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[#F5F5F3] flex items-center justify-center text-xl shrink-0">
              {RANK_MEDALS[i]}
            </div>

            {/* Call count */}
            <span className="text-[11px] flex items-center gap-1 text-[#6B6B67] w-fit">
              <Phone className="w-2.5 h-2.5" />
              {p.callCount} call{p.callCount !== 1 ? 's' : ''}
            </span>

            {/* Avatar + name */}
            <div className="flex items-center gap-3 pr-10">
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-medium shrink-0 bg-[#1D9E75]/12 text-[#1D9E75]">
                {nameInitials(p.name)}
              </div>
              <div className="min-w-0">
                <p className="font-medium text-base leading-tight truncate text-[#1A1A1A]">{p.name}</p>
                <p className="text-[11px] font-medium text-[#6B6B67]">{RANK_LABELS[i]} Place</p>
              </div>
            </div>

            {/* Best dimension */}
            {p.topDimension && (
              <div className="flex items-center gap-1.5 bg-[#F5F5F3] rounded-lg px-3 py-1.5">
                <TrendingUp className="w-3 h-3 shrink-0 text-[#6B6B67]" />
                <span className="text-[11px] truncate text-[#6B6B67]">Best: {p.topDimension}</span>
              </div>
            )}

            {/* Score bar — 20px height, 4px radius, tier color, bold white value inside */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] uppercase tracking-widest font-medium text-[#A8A8A3]">Avg Score</span>
                <span className="text-base font-medium tabular-nums text-[#1A1A1A]">
                  {p.avg}<span className="text-xs font-normal text-[#6B6B67]">/100</span>
                </span>
              </div>
              <div className="h-5 rounded bg-[#F5F5F3] overflow-hidden">
                <div
                  className={`h-full rounded transition-all duration-700 flex items-center justify-end px-2 ${scoreColor(p.avg)}`}
                  style={{ width: `${p.avg}%` }}
                >
                  <span className="text-[10px] font-bold text-white">{p.avg}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      </DialogContent>
    </Dialog>
  );
}

export function ScoreStatusBadge({ score }) {
  const status = scoreStatus(score);
  if (!status) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${status.cls}`}>
      <span aria-hidden>{status.icon}</span>
      {status.label}
    </span>
  );
}

export function TrendChart({ data }) {
  if (!data || data.length < 2) {
    return (
      <div className="h-[140px] flex items-center justify-center text-xs text-[#5F5E5A]">
        Not enough data yet for a trend chart
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={140}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#5F5E5A' }} axisLine={false} tickLine={false} />
        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#5F5E5A' }} axisLine={false} tickLine={false} width={28} />
        <ChartTooltip
          contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid hsl(var(--border))' }}
          formatter={(value) => [`${value}/100`, 'Avg score']}
        />
        <Line type="monotone" dataKey="avgScore" stroke="#F5A623" strokeWidth={2.5} dot={{ r: 3, fill: '#F5A623' }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function DimensionScore({ label, score, explanation }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <span className={`text-sm font-bold tabular-nums ${scoreTextColor(score)}`}>
          {score != null ? Math.round(score) : '—'}
        </span>
      </div>
      <div className="h-2 bg-[hsl(var(--surface-2))] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${scoreColor(score)}`}
          style={{ width: `${score ?? 0}%` }}
        />
      </div>
      {explanation && (
        <p className="text-[11px] text-muted-foreground leading-relaxed">{explanation}</p>
      )}
    </div>
  );
}

export function AnimatedCount({ value, suffix = '' }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const end = parseFloat(value);
    if (isNaN(end)) { setDisplay(value); return; }
    if (end === 0) { setDisplay(0); return; }
    let start = null;
    const step = (ts) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / 1200, 1);
      const eased = p * (2 - p);
      setDisplay(Math.floor(eased * end));
      if (p < 1) requestAnimationFrame(step);
      else setDisplay(end);
    };
    requestAnimationFrame(step);
  }, [value]);
  return <span>{display}{suffix}</span>;
}

export function ColFilter({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const active = value !== 'all';
  return (
    <div className="relative inline-block">
      <button onClick={() => setOpen(p => !p)} className={`flex items-center gap-1 group ${active ? 'text-[#F87217]' : ''}`}>
        {label}
        <span className="flex flex-col ml-1">
          <ChevronUp className={`w-2.5 h-2.5 -mb-0.5 ${active ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
          <ChevronDown className={`w-2.5 h-2.5 ${active ? 'text-[#F87217]' : 'text-muted-foreground/40 group-hover:text-muted-foreground'}`} />
        </span>
        {active && <span className="w-1.5 h-1.5 rounded-full bg-[#F87217] ml-0.5" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1 z-20 bg-card border border-border rounded-lg shadow-lg py-1 min-w-[180px]">
            {options.map(({ label: ol, value: ov }) => (
              <button key={ov} onClick={() => { onChange(ov); setOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-xs hover:bg-[hsl(var(--surface-2))] ${value === ov ? 'text-[#F87217] font-semibold' : 'text-foreground'}`}>
                {ol}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
