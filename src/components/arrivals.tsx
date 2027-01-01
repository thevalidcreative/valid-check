"use client";

import { useState } from "react";
import { timeIn } from "@/lib/format";

const SLOT = 15 * 60_000;
/** A round number at or above the tallest bar, and its half, when that is whole. */
const top = (max: number) => {
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map((m) => m * step).find((n) => n >= max) ?? max;
};

/** First arrivals in 15-minute slots. One series, so no legend: the heading names it. */
export function Arrivals({ data, timezone }: { data: { at: string; count: number }[]; timezone: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = top(Math.max(1, ...data.map((d) => d.count)));
  const lines = max > 1 && Number.isInteger(max / 2) ? [max, max / 2] : [max];
  const range = (at: string) => `${timeIn(at, timezone)} to ${timeIn(new Date(Date.parse(at) + SLOT), timezone)}`;
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const busiest = data.reduce((a, b) => (b.count > a.count ? b : a), data[0]);
  const shown = hover === null ? null : data[hover];

  return (
    <div>
      <div className="flex gap-3" role="img" aria-label={`Arrivals by quarter hour. The busiest was ${range(busiest.at)}, with ${people(busiest.count)}.`}>
        <div className="num relative h-44 w-6 text-right text-xs text-soft">
          {lines.map((n) => <span key={n} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(n / max) * 100}%` }}>{n}</span>)}
          <span className="absolute bottom-0 right-0 translate-y-1/2">0</span>
        </div>
        <div className="relative h-44 min-w-0 flex-1 border-b border-edge" onPointerLeave={() => setHover(null)}>
          {lines.map((n) => <div key={n} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(n / max) * 100}%` }} />)}
          <div className="absolute inset-0 flex gap-[2px]">
            {data.map((d, i) => (
              // The whole column responds, so a short bar is as easy to hit as a tall one.
              <div key={d.at} className="flex h-full min-w-0 max-w-9 flex-1 items-end" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                <div className="w-full rounded-t-[4px] bg-bar" style={{ height: `${(d.count / max) * 100}%`, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              </div>
            ))}
          </div>
          {shown && hover !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md bg-ink px-3 py-2 text-sm text-bg"
              style={hover < data.length / 2 ? { left: `min(${((hover + 1) / data.length) * 100}%, ${(hover + 1) * 2.35}rem)` } : { right: `max(0px, ${100 - (hover / data.length) * 100}%)` }}
            >
              <span className="num block font-bold">{people(shown.count)}</span>
              <span className="num">{range(shown.at)}</span>
            </div>
          )}
        </div>
      </div>
      <div className="num ml-9 mt-1 flex gap-[2px] text-xs text-soft" aria-hidden>
        {data.map((d, i) => <span key={d.at} className="min-w-0 max-w-9 flex-1 overflow-visible whitespace-nowrap">{i % labelEvery === 0 ? timeIn(d.at, timezone) : ""}</span>)}
      </div>
      <details className="mt-4">
        <summary className="text-sm font-semibold underline">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="num w-full max-w-sm text-left text-sm">
            <thead><tr className="border-b border-line"><th className="py-1.5">Time</th><th className="py-1.5 text-right">Arrivals</th></tr></thead>
            <tbody>{data.map((d) => <tr key={d.at} className="border-b border-line"><td className="py-1.5">{range(d.at)}</td><td className="py-1.5 text-right">{d.count}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
