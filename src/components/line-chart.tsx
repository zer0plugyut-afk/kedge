"use client";

import { ColorType, LineSeries, createChart, createSeriesMarkers, type Time, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { useDark } from "./theme-toggle";

/** A price line (CoinGecko history) with markers, for the backtest. */
export function LineChart({ points, markers, height = 300 }: { points: [number, number][]; markers: { time: number; color: string; text: string; shape: "circle" | "arrowDown" | "arrowUp" }[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const dark = useDark();
  useEffect(() => {
    if (!el.current || !points.length) return;
    const offset = -new Date().getTimezoneOffset() * 60;
    const c = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: dark ? "#9aa0a8" : "#6b6b6b", fontFamily: "var(--font-plex-mono), monospace", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: dark ? "rgba(160,190,230,0.06)" : "rgba(15,30,60,0.05)" }, horzLines: { color: dark ? "rgba(160,190,230,0.06)" : "rgba(15,30,60,0.05)" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true },
    });
    const last = points[points.length - 1][1];
    const precision = last >= 100 ? 2 : last >= 1 ? 4 : last >= 0.01 ? 5 : 7;
    const s = c.addSeries(LineSeries, { color: dark ? "#8cc6f6" : "#1f6fb8", lineWidth: 2, priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision } });
    s.setData(points.map(([t, v]) => ({ time: (Math.floor(t / 1000) + offset) as UTCTimestamp, value: v })));
    createSeriesMarkers<Time>(s, markers.map((m) => ({ time: (m.time + offset) as UTCTimestamp, position: m.shape === "arrowDown" ? "aboveBar" : "belowBar", color: m.color, shape: m.shape, text: m.text })));
    c.timeScale().fitContent();
    return () => c.remove();
  }, [points, markers, height, dark]);
  return <div ref={el} style={{ height }} className="w-full min-w-0" />;
}
