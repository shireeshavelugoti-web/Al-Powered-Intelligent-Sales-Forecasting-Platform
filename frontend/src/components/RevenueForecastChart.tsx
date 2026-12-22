import { memo, useMemo, useState } from "react";
import type { RevenueForecastResponse } from "../types/sales";
import { PlusIcon } from "./Icons";

interface RevenueForecastChartProps {
  forecast: RevenueForecastResponse | null;
  forecastError: string | null;
  loading: boolean;
  months: number;
  loggedMonthsCount: number;
  seedingSamples: boolean;
  onChangeMonths: (months: number) => void;
  onSeedSamples: () => Promise<void>;
  onOpenLogSale: () => void;
}

interface PlottedMonth {
  month: string;
  revenue: number;
  kind: "historical" | "forecast";
}

function formatAxisCurrency(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${Math.round(value / 1_000)}k`;
  return `$${Math.round(value)}`;
}

function formatExactCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatShortMonth(ym: string): string {
  const [year, month] = ym.split("-");
  const idx = Number(month) - 1;
  const names = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  if (!Number.isFinite(idx) || idx < 0 || idx > 11 || !year) return ym;
  return `${names[idx]} '${year.slice(-2)}`;
}

export const RevenueForecastChart = memo(function RevenueForecastChart({
  forecast,
  forecastError,
  loading,
  months,
  loggedMonthsCount,
  seedingSamples,
  onChangeMonths,
  onSeedSamples,
  onOpenLogSale,
}: RevenueForecastChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const series = useMemo<PlottedMonth[]>(() => {
    if (!forecast) return [];
    return [
      ...forecast.historical_data.map((pt) => ({
        ...pt,
        kind: "historical" as const,
      })),
      ...forecast.forecast_data.map((pt) => ({
        ...pt,
        kind: "forecast" as const,
      })),
    ];
  }, [forecast]);

  if (loading) {
    return (
      <div style={{ padding: "8px 0" }}>
        <div className="skeleton" style={{ height: 220, width: "100%" }} />
      </div>
    );
  }

  if (!forecast || series.length === 0) {
    return (
      <div className="revenue-empty-box">
        <div style={{ maxWidth: 480 }}>
          <h3
            style={{
              margin: "0 0 6px",
              fontSize: "var(--text-md)",
              color: "var(--ink-primary)",
            }}
          >
            {loggedMonthsCount === 0
              ? "No historical sales recorded yet"
              : `${loggedMonthsCount} of 3 required months logged`}
          </h3>
          <p
            style={{
              margin: "0 0 16px",
              fontSize: "var(--text-sm)",
              color: "var(--ink-secondary)",
              lineHeight: 1.55,
            }}
          >
            {forecastError ||
              "Linear Regression revenue forecasting unlocks automatically once sales records span at least 3 calendar months."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onOpenLogSale}
            >
              <PlusIcon size={14} />
              Record closed sale
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={seedingSamples}
              onClick={() => void onSeedSamples()}
            >
              {seedingSamples
                ? "Loading sample history..."
                : "Load 6-month sample sales history"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxRevenue = Math.max(
    1,
    ...series.map((pt) => pt.revenue)
  );
  const yCeiling = Math.ceil((maxRevenue * 1.15) / 1000) * 1000 || 1000;

  const plotLeft = 58;
  const plotRight = 626;
  const plotTop = 24;
  const plotBottom = 204;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const slotW = plotW / series.length;
  const barW = Math.min(34, Math.max(10, slotW * 0.56));

  const mapX = (index: number) => plotLeft + slotW * index + slotW / 2;
  const mapY = (value: number) =>
    plotBottom - (Math.max(0, value) / yCeiling) * plotH;

  const historicalCount = forecast.historical_data.length;
  const splitX =
    historicalCount > 0 && historicalCount < series.length
      ? plotLeft + slotW * historicalCount
      : null;

  const historicalPath = series
    .slice(0, historicalCount)
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${mapX(idx)} ${mapY(pt.revenue)}`)
    .join(" ");

  const forecastStartIdx = Math.max(0, historicalCount - 1);
  const forecastPath = series
    .slice(forecastStartIdx)
    .map(
      (pt, offset) =>
        `${offset === 0 ? "M" : "L"} ${mapX(forecastStartIdx + offset)} ${mapY(pt.revenue)}`
    )
    .join(" ");

  const hoveredPoint =
    hoveredIndex !== null && series[hoveredIndex] ? series[hoveredIndex] : null;

  const labelStep = series.length > 10 ? 2 : 1;

  return (
    <div style={{ position: "relative" }}>
      <div className="revenue-chart-meta">
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 2,
                background: "var(--chart-actual)",
                display: "inline-block",
              }}
            />
            Recorded revenue
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 2,
                background: "var(--chart-forecast-fill)",
                border: "1.5px dashed var(--chart-forecast)",
                display: "inline-block",
              }}
            />
            {forecast.model} ({forecast.forecast_months}M)
          </span>
        </div>

        <div className="filter-pills" role="group" aria-label="Forecast horizon">
          {[3, 6, 12].map((horizon) => (
            <button
              key={horizon}
              type="button"
              className={`filter-pill ${months === horizon ? "is-active" : ""}`}
              style={{ height: 26, padding: "0 10px" }}
              onClick={() => onChangeMonths(horizon)}
            >
              {horizon}M
            </button>
          ))}
        </div>
      </div>

      <svg
        width="100%"
        viewBox="0 0 644 236"
        role="img"
        aria-label="Monthly historical sales revenue and Linear Regression forecast chart"
        style={{ display: "block", overflow: "visible" }}
      >
        {[0, 0.33, 0.66, 1].map((ratio, idx) => {
          const val = yCeiling * ratio;
          const y = mapY(val);
          return (
            <g key={idx}>
              <line
                x1={plotLeft}
                y1={y}
                x2={plotRight}
                y2={y}
                stroke={idx === 0 ? "var(--border-strong)" : "var(--chart-grid)"}
                strokeWidth={idx === 0 ? "1.2" : "1"}
              />
              <text
                x={plotLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--chart-axis)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatAxisCurrency(val)}
              </text>
            </g>
          );
        })}

        {splitX !== null && (
          <g>
            <rect
              x={splitX}
              y={plotTop}
              width={plotRight - splitX}
              height={plotH}
              fill="var(--bg-surface-subtle)"
            />
            <line
              x1={splitX}
              y1={plotTop}
              x2={splitX}
              y2={plotBottom}
              stroke="var(--border-strong)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
            <text
              x={splitX + 8}
              y={plotTop + 11}
              fontSize="9.5"
              fontWeight="600"
              fill="var(--accent-ink)"
            >
              Projected window
            </text>
          </g>
        )}

        {series.map((pt, idx) => {
          const cx = mapX(idx);
          const y = mapY(pt.revenue);
          const height = Math.max(2, plotBottom - y);
          const isForecast = pt.kind === "forecast";
          const isHovered = hoveredIndex === idx;

          return (
            <g
              key={`${pt.month}-${pt.kind}`}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <rect
                x={plotLeft + slotW * idx}
                y={plotTop}
                width={slotW}
                height={plotH}
                fill="transparent"
              />
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={height}
                rx="3"
                fill={
                  isForecast
                    ? isHovered
                      ? "var(--chart-forecast-hover)"
                      : "var(--chart-forecast-fill)"
                    : isHovered
                      ? "var(--chart-actual-bar-hover)"
                      : "var(--chart-actual-bar)"
                }
                stroke={isForecast ? "var(--chart-forecast)" : "none"}
                strokeWidth={isForecast ? "1.4" : "0"}
                strokeDasharray={isForecast ? "4 3" : undefined}
              />
              {idx % labelStep === 0 && (
                <text
                  x={cx}
                  y={plotBottom + 16}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isHovered ? "700" : "500"}
                  fill={isForecast ? "var(--accent-ink)" : "var(--chart-axis)"}
                >
                  {formatShortMonth(pt.month)}
                </text>
              )}
            </g>
          );
        })}

        {historicalPath && (
          <path
            d={historicalPath}
            fill="none"
            stroke="var(--chart-actual)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {forecastPath && (
          <path
            d={forecastPath}
            fill="none"
            stroke="var(--chart-forecast)"
            strokeWidth="2.2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {series.map((pt, idx) => {
          const cx = mapX(idx);
          const cy = mapY(pt.revenue);
          const isForecast = pt.kind === "forecast";
          const isHovered = hoveredIndex === idx;
          return (
            <circle
              key={`dot-${pt.month}-${pt.kind}`}
              cx={cx}
              cy={cy}
              r={isHovered ? 5.5 : 3.6}
              fill={isForecast ? "var(--bg-surface)" : "var(--chart-actual)"}
              stroke={isForecast ? "var(--chart-forecast)" : "var(--bg-surface)"}
              strokeWidth="1.8"
              pointerEvents="none"
            />
          );
        })}
      </svg>

      {hoveredPoint && (
        <div
          style={{
            position: "absolute",
            right: 8,
            top: 38,
            background: "var(--chart-tooltip-bg)",
            color: "var(--chart-tooltip-fg)",
            border: "1px solid var(--border-strong)",
            padding: "8px 11px",
            borderRadius: "var(--radius-md)",
            fontSize: "var(--text-xs)",
            pointerEvents: "none",
            boxShadow: "var(--shadow-popover)",
          }}
        >
          <div style={{ fontWeight: 700 }}>{formatShortMonth(hoveredPoint.month)}</div>
          <div className="tabular" style={{ marginTop: 2, fontWeight: 700 }}>
            {formatExactCurrency(hoveredPoint.revenue)}
          </div>
          <div style={{ opacity: 0.78, marginTop: 2 }}>
            {hoveredPoint.kind === "forecast"
              ? "Linear Regression projection"
              : "Recorded monthly revenue"}
          </div>
        </div>
      )}
    </div>
  );
});
