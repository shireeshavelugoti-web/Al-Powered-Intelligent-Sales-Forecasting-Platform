import { Plus } from "lucide-react";
import type { SalesPerformanceResponse } from "../../types/sales";
import { Card, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

interface SalesLeaderboardPanelProps {
  performance: SalesPerformanceResponse | undefined;
  isLoading: boolean;
  windowLabel: string;
  onOpenLogSale: () => void;
}

function formatCompactCurrency(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function formatFullCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function SalesLeaderboardPanel({
  performance,
  isLoading,
  windowLabel,
  onOpenLogSale,
}: SalesLeaderboardPanelProps) {
  const maxRepRevenue =
    performance && performance.rankings.length > 0
      ? Math.max(1, ...performance.rankings.map((r) => r.total_revenue))
      : 1;

  return (
    <Card aria-label="Salesperson leaderboard">
      <CardHeader>
        <div>
          <CardTitle>Salesperson Leaderboard</CardTitle>
          <CardDescription>
            {performance
              ? `${performance.total_salespeople} active rep${
                  performance.total_salespeople === 1 ? "" : "s"
                } · ${windowLabel}`
              : `Closed revenue ranked by rep · ${windowLabel}`}
          </CardDescription>
        </div>
      </CardHeader>

      {isLoading ? (
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={{ height: 42, width: "100%" }} />
          ))}
        </div>
      ) : !performance || performance.rankings.length === 0 ? (
        <div
          style={{
            padding: "24px 20px",
            fontSize: "var(--text-sm)",
            color: "var(--ink-secondary)",
          }}
        >
          <p style={{ margin: "0 0 12px" }}>
            No closed sales logged in this timeframe.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenLogSale}
          >
            <Plus size={13} aria-hidden="true" />
            Record closed sale
          </button>
        </div>
      ) : (
        <div className="ledger-rows">
          {performance.rankings.map((rep) => {
            const barPct = Math.max(
              8,
              Math.round((rep.total_revenue / maxRepRevenue) * 100)
            );
            return (
              <div key={rep.salesperson_name} className="leaderboard-row">
                <div className="leaderboard-row-top">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      minWidth: 0,
                    }}
                  >
                    <span className="mono leaderboard-rank">#{rep.rank}</span>
                    <span
                      style={{
                        fontWeight: 600,
                        fontSize: "var(--text-sm)",
                        color: "var(--ink-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {rep.salesperson_name}
                    </span>
                  </div>
                  <span
                    className="tabular"
                    style={{
                      fontWeight: 700,
                      fontSize: "var(--text-sm)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    {formatFullCurrency(rep.total_revenue)}
                  </span>
                </div>
                <div className="leaderboard-bar-track" aria-hidden="true">
                  <div
                    className="leaderboard-bar-fill"
                    style={{
                      width: `${barPct}%`,
                      background:
                        rep.rank === 1
                          ? "var(--accent)"
                          : "var(--ink-primary)",
                    }}
                  />
                </div>
                <div className="leaderboard-row-sub tabular">
                  <span>
                    {rep.total_sales} closed deal
                    {rep.total_sales === 1 ? "" : "s"}
                  </span>
                  <span>Avg {formatCompactCurrency(rep.average_sale_value)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
