import type {
  RevenueForecastResponse,
  SalesPerformanceResponse,
} from "../../types/sales";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

interface KpiSummaryStripProps {
  loading: boolean;
  forecastMonths: number;
  loggedMonthsCount: number;
  forecast: RevenueForecastResponse | null;
  performance: SalesPerformanceResponse | undefined;
  activeCount: number;
  totalLeads: number;
  wonCount: number;
  meanProb: number | null;
  highPriorityCount: number;
  scoredCount: number;
}

function formatCompactCurrency(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

export function KpiSummaryStrip({
  loading,
  forecastMonths,
  loggedMonthsCount,
  forecast,
  performance,
  activeCount,
  totalLeads,
  wonCount,
  meanProb,
  highPriorityCount,
  scoredCount,
}: KpiSummaryStripProps) {
  if (loading) {
    return (
      <Card aria-label="Dashboard summary metrics loading">
        <div className="dashboard-kpi-strip" role="status" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="dashboard-kpi-cell">
              <Skeleton style={{ height: 14, width: "55%", marginBottom: 8 }} />
              <Skeleton style={{ height: 28, width: "45%", marginBottom: 6 }} />
              <Skeleton style={{ height: 12, width: "70%" }} />
            </div>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <Card aria-label="Dashboard summary metrics">
      <div className="dashboard-kpi-strip">
        <div className="dashboard-kpi-cell">
          <div className="dashboard-kpi-label">
            Projected revenue ({forecastMonths}M)
          </div>
          <div className="dashboard-kpi-value is-accent tabular">
            {forecast
              ? formatCompactCurrency(forecast.total_predicted_revenue)
              : "—"}
          </div>
          <div className="dashboard-kpi-sub">
            {forecast
              ? `${forecast.model} · ${forecast.historical_data.length} mo history`
              : `${loggedMonthsCount}/3 months logged for forecast`}
          </div>
        </div>

        <div className="dashboard-kpi-cell">
          <div className="dashboard-kpi-label">Closed revenue</div>
          <div className="dashboard-kpi-value tabular">
            {performance
              ? formatCompactCurrency(performance.total_revenue)
              : "$0"}
          </div>
          <div className="dashboard-kpi-sub">
            {performance && performance.total_sales > 0
              ? `${performance.total_sales} sales · Top: ${performance.top_performer ?? "—"}`
              : "No sales records in range"}
          </div>
        </div>

        <div className="dashboard-kpi-cell">
          <div className="dashboard-kpi-label">Active pipeline</div>
          <div className="dashboard-kpi-value tabular">{activeCount}</div>
          <div className="dashboard-kpi-sub">
            {totalLeads} matching leads · {wonCount} closed won
          </div>
        </div>

        <div className="dashboard-kpi-cell">
          <div className="dashboard-kpi-label">Mean ML conversion</div>
          <div className="dashboard-kpi-value is-positive tabular">
            {meanProb !== null ? `${meanProb.toFixed(1)}%` : "—"}
          </div>
          <div className="dashboard-kpi-sub">
            {highPriorityCount} high-priority (≥ 80) · {scoredCount}/{totalLeads} scored
          </div>
        </div>
      </div>
    </Card>
  );
}
