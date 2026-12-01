"use client";

import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineStyle, createChart, createSeriesMarkers, type IChartApi, type ISeriesApi, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { Candle } from "@/lib/types";
import { useDark } from "./theme-toggle";

export type PriceLine = { price: number; title: string; color: string; dashed?: boolean };
export type ChartMarker = { time: number; text: string; color: string; position?: "aboveBar" | "belowBar"; shape?: "arrowUp" | "arrowDown" | "circle" };

/**
 * TradingView Lightweight Charts fed by CoinGecko candles, with the position's entry, liquidation and guard trigger as
 * price lines and top-ups as markers. Times are shown in the viewer's local time zone.
 */
export function PriceChart({ candles, lines = [], markers = [], health, height = 320, fit = "all" }: { candles: Candle[]; lines?: PriceLine[]; markers?: ChartMarker[]; health?: { time: number; value: number }[]; height?: number; fit?: "all" | "keep" }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const hist = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLines = useRef<ReturnType<ISeriesApi<"Candlestick">["createPriceLine"]>[]>([]);
  const markerApi = useRef<ReturnType<typeof createSeriesMarkers<Time>> | null>(null);
  const dark = useDark();

  useEffect(() => {
    if (!el.current) return;
    const offset = -new Date().getTimezoneOffset() * 60;
    const c = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8c9199", fontFamily: "var(--font-plex-mono), monospace", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(140,145,153,0.10)" }, horzLines: { color: "rgba(140,145,153,0.10)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: health ? 0.22 : 0.06 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, tickMarkFormatter: undefined },
      crosshair: { mode: CrosshairMode.Magnet },
      localization: { timeFormatter: (t: number) => new Date((t - offset) * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) },
    });
    series.current = c.addSeries(CandlestickSeries, { upColor: "#0a9b4a", downColor: "#e0384b", borderVisible: false, wickUpColor: "#0a9b4a", wickDownColor: "#e0384b", priceFormat: { type: "price", precision: 6, minMove: 0.000001 } });
    if (health) {
      hist.current = c.addSeries(HistogramSeries, { priceScaleId: "health", priceFormat: { type: "custom", formatter: (v: number) => v.toFixed(0) } });
      c.priceScale("health").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    }
    markerApi.current = createSeriesMarkers(series.current, []);
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
      hist.current = null;
      priceLines.current = [];
    };
    // Health pane is decided on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height]);

  useEffect(() => {
    chart.current?.applyOptions({ layout: { textColor: dark ? "#9aa0a8" : "#6b6b6b" }, grid: { vertLines: { color: dark ? "rgba(160,190,230,0.06)" : "rgba(15,30,60,0.05)" }, horzLines: { color: dark ? "rgba(160,190,230,0.06)" : "rgba(15,30,60,0.05)" } } });
  }, [dark]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    const offset = -new Date().getTimezoneOffset() * 60;
    const p = candles[candles.length - 1]?.close ?? 1;
    const precision = p >= 100 ? 2 : p >= 1 ? 4 : p >= 0.01 ? 5 : 7;
    s.applyOptions({ priceFormat: { type: "price", precision, minMove: 1 / 10 ** precision } });
    s.setData(candles.map((c) => ({ time: (c.time + offset) as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    if (hist.current && health) hist.current.setData(health.map((h) => ({ time: (h.time + offset) as UTCTimestamp, value: h.value, color: h.value < 30 ? "rgba(224,56,75,0.55)" : h.value < 50 ? "rgba(255,176,32,0.55)" : "rgba(10,155,74,0.35)" })));
    // Keep entry, trigger and liquidation in view even when price is far from them.
    const levels = lines.map((l) => l.price).filter((x) => Number.isFinite(x) && x > 0);
    s.applyOptions({
      autoscaleInfoProvider: (base: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
        const r = base();
        if (!r?.priceRange || !levels.length) return r;
        return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, ...levels), maxValue: Math.max(r.priceRange.maxValue, ...levels) } };
      },
    });
    for (const l of priceLines.current) s.removePriceLine(l);
    priceLines.current = lines.filter((l) => Number.isFinite(l.price) && l.price > 0).map((l) => s.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true, title: l.title }));
    markerApi.current?.setMarkers(
      markers.map((m): SeriesMarker<Time> => ({ time: (m.time + offset) as UTCTimestamp, position: m.position ?? "belowBar", color: m.color, shape: m.shape ?? "arrowUp", text: m.text })),
    );
    if (fit === "all") chart.current?.timeScale().fitContent();
  }, [candles, lines, markers, health, fit]);

  return <div ref={el} style={{ height }} className="w-full min-w-0" />;
}
