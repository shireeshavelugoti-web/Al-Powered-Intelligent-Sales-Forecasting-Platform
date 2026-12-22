import { useMemo } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { useDashboardFilters, type ForecastHorizon } from "../hooks/useDashboardFilters";
import {
  useRevenueForecastQuery,
  useSalesPerformanceQuery,
  useSalesRecordsQuery,
  useSeedSampleSalesMutation,
} from "../hooks/useDashboardQueries";
import type { Lead, LeadIntelligenceBundle } from "../types/sales";
import type { DirectoryDisplayMode } from "./DirectoryView";
import { EmptySignalIllustration } from "./Icons";
import { PipelineForecastChart } from "./PipelineForecastChart";
import type { PipelineLedgerTab } from "./PipelineLedgerView";
import { QueryErrorBoundary } from "./QueryErrorBoundary";
import { RevenueForecastChart } from "./RevenueForecastChart";
import { KpiSummaryStrip } from "./dashboard/KpiSummaryStrip";
import { PaginatedLeadsTable } from "./dashboard/PaginatedLeadsTable";
import { SalesLeaderboardPanel } from "./dashboard/SalesLeaderboardPanel";
import { TopFilterBar } from "./dashboard/TopFilterBar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

interface DashboardViewProps {
  leads: Lead[];
  intelligence: Record<number, LeadIntelligenceBundle>;
  loading: boolean;
  seedingSamples: boolean;
  analyzingLeadIds: Record<number, boolean>;
  onOpenLead: (leadId: number) => void;
  onUpdateStage: (leadId: number, status: string) => Promise<void>;
  onRunQuickAnalysis: (leadId: number) => Promise<void>;
  onOpenCreateDrawer: () => void;
  onSeedSamples: () => Promise<void>;
  onOpenDirectory: (opts?: {
    stage?: string;
    mode?: DirectoryDisplayMode;
  }) => void;
  onOpenPipelineLedger: (opts?: {
    tab?: PipelineLedgerTab;
    stage?: string;
    openSaleForm?: boolean;
  }) => void;
  onNotify: (msg: string) => void;
}

export function DashboardView({
  leads,
  intelligence,
  loading,
  seedingSamples,
  analyzingLeadIds,
  onOpenLead,
  onUpdateStage,
  onRunQuickAnalysis,
  onOpenCreateDrawer,
  onSeedSamples,
  onOpenDirectory,
  onOpenPipelineLedger,
  onNotify,
}: DashboardViewProps) {
  const {
    filters,
    hasActiveFilters,
    setHorizon,
    setDateWindow,
    setCustomDates,
    setStage,
    setSearchQuery,
    setSorting,
    setPage,
    setPageSize,
    resetFilters,
  } = useDashboardFilters();

  const salesRecordsQuery = useSalesRecordsQuery(200);
  const forecastQuery = useRevenueForecastQuery(filters.horizon);
  const performanceQuery = useSalesPerformanceQuery(filters, 8);
  const seedSalesMutation = useSeedSampleSalesMutation();

  const salesRecords = salesRecordsQuery.data ?? [];
  const forecast = forecastQuery.data ?? null;
  const performance = performanceQuery.data;

  const loggedMonthsCount = useMemo(
    () => new Set(salesRecords.map((r) => r.sale_date.slice(0, 7))).size,
    [salesRecords]
  );

  const scopedLeads = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return leads.filter((lead) => {
      if (filters.stage !== "All" && lead.status !== filters.stage) return false;
      if (!q) return true;
      return (
        lead.company_name.toLowerCase().includes(q) ||
        lead.industry.toLowerCase().includes(q) ||
        (lead.contact_person ?? "").toLowerCase().includes(q) ||
        (lead.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [leads, filters.stage, filters.q]);

  const stats = useMemo(() => {
    const activeLeads = scopedLeads.filter((l) => l.status !== "Lost");
    const scored = scopedLeads.filter(
      (l) => typeof intelligence[l.id]?.score?.conversation_probability === "number"
    );
    const analyzed = scopedLeads.filter((l) => Boolean(intelligence[l.id]?.analysis));
    const highPriority = scopedLeads.filter(
      (l) => (intelligence[l.id]?.score?.total_score ?? 0) >= 80
    );
    const meanProb =
      scored.length > 0
        ? scored.reduce(
            (sum, l) =>
              sum + (intelligence[l.id]?.score?.conversation_probability ?? 0),
            0
          ) / scored.length
        : null;
    const meanScore =
      scored.length > 0
        ? scored.reduce(
            (sum, l) => sum + (intelligence[l.id]?.score?.total_score ?? 0),
            0
          ) / scored.length
        : null;
    const wonCount = scopedLeads.filter((l) => l.status === "Won").length;

    return {
      total: scopedLeads.length,
      activeCount: activeLeads.length,
      scoredCount: scored.length,
      analyzedCount: analyzed.length,
      highPriorityCount: highPriority.length,
      meanProb,
      meanScore,
      wonCount,
      unscoredCount: scopedLeads.length - scored.length,
    };
  }, [scopedLeads, intelligence]);

  const windowLabel =
    filters.window === "30d"
      ? "Last 30 days"
      : filters.window === "90d"
        ? "Last 90 days"
        : filters.window === "custom"
          ? `${filters.start || "Start"} – ${filters.end || "Today"}`
          : "All time";

  const handleSeedSampleSales = async () => {
    try {
      await seedSalesMutation.mutateAsync();
      onNotify("Loaded 6 months of sample revenue records.");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to load sample sales records."
      );
    }
  };

  if (
    !loading &&
    !salesRecordsQuery.isPending &&
    leads.length === 0 &&
    salesRecords.length === 0
  ) {
    return (
      <Card>
        <div className="empty-state">
          <EmptySignalIllustration />
          <h2 className="empty-state-title">Your sales intelligence dashboard is ready</h2>
          <p className="empty-state-desc">
            Add prospects to unlock AI briefings and RandomForest conversion scoring, or
            record closed sales to activate Linear Regression revenue forecasting and team
            performance rankings.
          </p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenCreateDrawer}
            >
              <Plus size={16} aria-hidden="true" />
              Add first prospect
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={seedingSamples}
              onClick={() => void onSeedSamples()}
            >
              {seedingSamples ? "Adding sample accounts..." : "Load 6 sample B2B accounts"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={seedSalesMutation.isPending}
              onClick={() => void handleSeedSampleSales()}
            >
              {seedSalesMutation.isPending
                ? "Loading sample sales..."
                : "Load 6-month sample sales history"}
            </button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <TopFilterBar
        filters={filters}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={setSearchQuery}
        onHorizonChange={setHorizon}
        onDateWindowChange={setDateWindow}
        onCustomDatesChange={setCustomDates}
        onStageChange={setStage}
        onResetFilters={resetFilters}
        onOpenCreateDrawer={onOpenCreateDrawer}
        onOpenLogSale={() =>
          onOpenPipelineLedger({ tab: "sales", openSaleForm: true })
        }
      />

      <KpiSummaryStrip
        loading={loading && salesRecordsQuery.isPending}
        forecastMonths={filters.horizon}
        loggedMonthsCount={loggedMonthsCount}
        forecast={forecast}
        performance={performance}
        activeCount={stats.activeCount}
        totalLeads={stats.total}
        wonCount={stats.wonCount}
        meanProb={stats.meanProb}
        highPriorityCount={stats.highPriorityCount}
        scoredCount={stats.scoredCount}
      />

      <div className="forecast-hero-grid" style={{ marginBottom: 0 }}>
        <QueryErrorBoundary title="Revenue Forecast">
          <Card aria-label="Revenue trajectory and linear forecast">
            <CardHeader style={{ flexWrap: "wrap" }}>
              <div>
                <CardTitle>Revenue Trajectory &amp; Linear Forecast</CardTitle>
                <CardDescription>
                  Monthly closed revenue alongside scikit-learn Linear Regression projections
                </CardDescription>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onOpenPipelineLedger({ tab: "sales", openSaleForm: true })
                }
              >
                <Plus size={13} aria-hidden="true" />
                Log sale
              </button>
            </CardHeader>
            <CardContent>
              <RevenueForecastChart
                forecast={forecast}
                forecastError={
                  loggedMonthsCount > 0 && loggedMonthsCount < 3
                    ? "At least three months of data are required for forecasting."
                    : null
                }
                loading={forecastQuery.isPending}
                months={filters.horizon}
                loggedMonthsCount={loggedMonthsCount}
                seedingSamples={seedSalesMutation.isPending}
                onChangeMonths={(m) =>
                  setHorizon((m === 6 || m === 12 ? m : 3) as ForecastHorizon)
                }
                onSeedSamples={handleSeedSampleSales}
                onOpenLogSale={() =>
                  onOpenPipelineLedger({ tab: "sales", openSaleForm: true })
                }
              />
            </CardContent>
          </Card>
        </QueryErrorBoundary>

        <QueryErrorBoundary title="Salesperson Leaderboard">
          <SalesLeaderboardPanel
            performance={performance}
            isLoading={performanceQuery.isPending}
            windowLabel={windowLabel}
            onOpenLogSale={() =>
              onOpenPipelineLedger({ tab: "sales", openSaleForm: true })
            }
          />
        </QueryErrorBoundary>
      </div>

      <div className="forecast-hero-grid" style={{ marginBottom: 0 }}>
        <QueryErrorBoundary title="Pipeline Calibration">
          <Card aria-label="Pipeline trajectory and probability matrix">
            <CardHeader style={{ flexWrap: "wrap" }}>
              <div>
                <CardTitle>Pipeline Trajectory &amp; Conversion Calibration</CardTitle>
                <CardDescription>
                  Click a stage bar to filter the table below, or click any plot point to open its workbench
                </CardDescription>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onOpenDirectory({ mode: "board", stage: filters.stage })
                }
              >
                Open Stage Board
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </CardHeader>
            <CardContent>
              <PipelineForecastChart
                leads={leads}
                intelligence={intelligence}
                activeStageFilter={filters.stage}
                onSelectStage={setStage}
                onOpenLead={onOpenLead}
              />
            </CardContent>
          </Card>
        </QueryErrorBoundary>

        <Card aria-label="Forecast readiness ledger">
          <CardHeader>
            <div>
              <CardTitle>Forecast Readiness</CardTitle>
              <CardDescription>Filtered database coverage</CardDescription>
            </div>
          </CardHeader>
          <div className="ledger-rows">
            <div className="ledger-row">
              <div>
                <div className="ledger-row-label">Active pipeline accounts</div>
                <div className="ledger-row-sub">
                  {stats.total} matching · {stats.wonCount} closed won
                </div>
              </div>
              <div className="ledger-row-value">{stats.activeCount}</div>
            </div>
            <div className="ledger-row">
              <div>
                <div className="ledger-row-label">Mean ML conversion probability</div>
                <div className="ledger-row-sub">
                  {stats.scoredCount} of {stats.total} scored via scikit-learn RF
                </div>
              </div>
              <div className="ledger-row-value is-accent">
                {stats.meanProb !== null ? `${stats.meanProb.toFixed(1)}%` : "—"}
              </div>
            </div>
            <div className="ledger-row">
              <div>
                <div className="ledger-row-label">High-priority queue (≥ 80)</div>
                <div className="ledger-row-sub">
                  Mean heuristic score:{" "}
                  {stats.meanScore !== null ? `${stats.meanScore.toFixed(0)}/100` : "—"}
                </div>
              </div>
              <div className="ledger-row-value is-positive">
                {stats.highPriorityCount}
              </div>
            </div>
            <div className="ledger-row">
              <div>
                <div className="ledger-row-label">AI company intelligence coverage</div>
                <div className="ledger-row-sub">
                  {stats.unscoredCount > 0
                    ? `${stats.unscoredCount} accounts awaiting ML scoring`
                    : "All matching accounts scored"}
                </div>
              </div>
              <div className="ledger-row-value">
                {stats.analyzedCount}/{stats.total}
              </div>
            </div>
          </div>
        </Card>
      </div>

      <QueryErrorBoundary title="Pipeline Accounts Table">
        <PaginatedLeadsTable
          leads={leads}
          intelligence={intelligence}
          loading={loading}
          analyzingLeadIds={analyzingLeadIds}
          stageFilter={filters.stage}
          searchQuery={filters.q}
          sortKey={filters.sort}
          sortDir={filters.dir}
          page={filters.page}
          pageSize={filters.pageSize}
          onSortChange={setSorting}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onStageFilterChange={setStage}
          onUpdateStage={onUpdateStage}
          onRunQuickAnalysis={onRunQuickAnalysis}
          onOpenLead={onOpenLead}
          onResetFilters={resetFilters}
        />
      </QueryErrorBoundary>
    </div>
  );
}
