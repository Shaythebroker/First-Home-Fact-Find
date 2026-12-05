import { useId, useMemo, useState } from "react";
import { formatAud, formatPercent, repaymentSeries, type RepaymentPoint } from "@/lib/capacity";

const VB_W = 640;
const VB_H = 280;
const PAD = { l: 52, r: 16, t: 12, b: 32 };

type Props = {
  loan: number;
  annualRate: number;
  years: number;
};

export function RepaymentChart({ loan, annualRate, years }: Props) {
  const points = useMemo(() => repaymentSeries(loan, annualRate, years), [loan, annualRate, years]);
  const [index, setIndex] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");

  if (points.length < 2) {
    return (
      <p className="mt-3 text-sm text-muted">The repayment graph appears once there is a loan to repay.</p>
    );
  }

  const plotW = VB_W - PAD.l - PAD.r;
  const plotH = VB_H - PAD.t - PAD.b;
  const maxOwing = Math.max(...points.map((point) => point.owing), 1);
  const lastMonth = points[points.length - 1].month;
  const xOf = (month: number) => PAD.l + (month / lastMonth) * plotW;
  const yOf = (value: number) => PAD.t + (1 - value / maxOwing) * plotH;
  const baseline = PAD.t + plotH;
  const active = index == null ? null : points[index];

  function area(key: keyof Pick<RepaymentPoint, "principal" | "owing">) {
    const first = points[0];
    let d = `M ${xOf(first.month).toFixed(1)} ${yOf(first[key]).toFixed(1)}`;
    for (let i = 1; i < points.length; i++) {
      d += ` L ${xOf(points[i].month).toFixed(1)} ${yOf(points[i][key]).toFixed(1)}`;
    }
    d += ` L ${xOf(lastMonth).toFixed(1)} ${baseline.toFixed(1)} L ${xOf(0).toFixed(1)} ${baseline.toFixed(1)} Z`;
    return d;
  }

  function select(clientX: number, width: number) {
    const x = (clientX / width) * VB_W;
    const t = (x - PAD.l) / plotW;
    const month = Math.min(lastMonth, Math.max(0, t * lastMonth));
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < points.length; i++) {
      const distance = Math.abs(points[i].month - month);
      if (distance < best) {
        best = distance;
        nearest = i;
      }
    }
    setIndex(nearest);
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((share) => maxOwing * share);
  const xTicks = yearTicks(years);
  const tipPercent = active ? (xOf(active.month) / VB_W) * 100 : 0;
  const tipRight = tipPercent > 58;

  return (
    <figure className="mt-3">
      <figcaption className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold">Repayment graph</span>
        <span className="flex items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: "linear-gradient(90deg, #ff9a2e, #ee3d96)" }} aria-hidden="true" />
            Principal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: "linear-gradient(90deg, #ff9a2e66, #ee3d9666)" }} aria-hidden="true" />
            Owing
          </span>
        </span>
      </figcaption>
      <div className="relative mt-2 overflow-hidden rounded-control border border-line bg-paper">
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="block h-auto w-full touch-pan-y"
          role="img"
          aria-label={`Principal and amount still owing on a ${formatAud(loan)} loan at ${formatPercent(annualRate)} over ${years} years. Move across the graph to read a year.`}
          tabIndex={0}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            select(event.clientX - rect.left, rect.width);
          }}
          onPointerLeave={() => setIndex(null)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            const current = index ?? 0;
            const next = event.key === "ArrowRight" ? current + 1 : current - 1;
            setIndex(Math.min(points.length - 1, Math.max(0, next)));
          }}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.l}
                x2={VB_W - PAD.r}
                y1={yOf(tick)}
                y2={yOf(tick)}
                stroke="#e8e8ed"
                strokeWidth="1"
              />
              <text x={PAD.l - 8} y={yOf(tick) + 4} textAnchor="end" fill="#6e6e73" fontSize="11">
                {compactMoney(tick)}
              </text>
            </g>
          ))}
          <defs>
            <linearGradient id={`${gradientId}-principal`} x1={PAD.l} y1="0" x2={VB_W - PAD.r} y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff9a2e" />
              <stop offset="42%" stopColor="#ff5b62" />
              <stop offset="100%" stopColor="#ee3d96" />
            </linearGradient>
            <linearGradient id={`${gradientId}-owing`} x1={PAD.l} y1="0" x2={VB_W - PAD.r} y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff9a2e" stopOpacity="0.45" />
              <stop offset="42%" stopColor="#ff5b62" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#ee3d96" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path d={area("owing")} fill={`url(#${gradientId}-owing)`} />
          <path d={area("principal")} fill={`url(#${gradientId}-principal)`} />
          {xTicks.map((year) => (
            <text
              key={year}
              x={xOf(Math.min(lastMonth, year * 12))}
              y={VB_H - 10}
              textAnchor="middle"
              fill="#6e6e73"
              fontSize="11"
            >
              {year}
            </text>
          ))}
          {active ? (
            <g>
              <line
                x1={xOf(active.month)}
                x2={xOf(active.month)}
                y1={PAD.t}
                y2={baseline}
                stroke="#ee3d96"
                strokeWidth="1.5"
              />
              <circle cx={xOf(active.month)} cy={yOf(active.principal)} r="4.5" fill="#fff" stroke="#ff5b62" strokeWidth="2" />
              <circle cx={xOf(active.month)} cy={yOf(active.owing)} r="4.5" fill="#fff" stroke="#ee3d96" strokeWidth="2" />
            </g>
          ) : null}
        </svg>
        {active ? (
          <div
            className="pointer-events-none absolute top-3 z-10 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-sm"
            style={
              tipRight
                ? { right: `${Math.max(0, 100 - tipPercent)}%`, transform: "translateX(-8px)" }
                : { left: `${tipPercent}%`, transform: "translateX(8px)" }
            }
          >
            <p className="font-semibold">{yearLabel(active.month)}</p>
            <p className="mt-1 flex justify-between gap-4 tabular-nums">
              <span className="text-muted">Principal</span>
              <span>{formatAud(active.principal)}</span>
            </p>
            <p className="flex justify-between gap-4 tabular-nums">
              <span className="text-muted">Owing</span>
              <span>{formatAud(active.owing)}</span>
            </p>
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {active
            ? `${yearLabel(active.month)}. Principal ${formatAud(active.principal)}. Owing ${formatAud(active.owing)}.`
            : ""}
        </p>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Principal is what is left of the loan. Owing is every repayment still to be made, including interest.
        Shown at {formatPercent(annualRate)}, not the assessment rate.
      </p>
    </figure>
  );
}

function yearTicks(years: number): number[] {
  const end = Math.max(1, Math.round(years));
  const step = end <= 10 ? 1 : end <= 20 ? 5 : 10;
  const ticks = [0];
  for (let year = step; year < end; year += step) ticks.push(year);
  if (ticks[ticks.length - 1] !== end) ticks.push(end);
  return ticks;
}

function yearLabel(month: number): string {
  const year = Math.floor(month / 12);
  const extra = month % 12;
  if (extra === 0) return `Year ${year}`;
  return `Year ${year} · month ${extra}`;
}

function compactMoney(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `$${millions >= 10 ? Math.round(millions) : millions.toFixed(1).replace(/\.0$/, "")}m`;
  }
  if (value >= 1000) return `$${Math.round(value / 1000)}k`;
  return `$${Math.round(value)}`;
}
