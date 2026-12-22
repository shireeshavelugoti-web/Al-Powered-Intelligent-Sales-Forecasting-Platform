import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  useCreateSaleMutation,
  useRevenueForecastQuery,
  useSalesPerformanceQuery,
  useSalesRecordsQuery,
  useSeedSampleSalesMutation,
} from "../hooks/useDashboardQueries";
import { PlusIcon, SearchIcon } from "./Icons";

export type PipelineLedgerTab = "pipeline" | "sales";

interface PipelineLedgerViewProps {
  initialShowSaleForm?: boolean;
  prefillDescription?: string;
  onNotify: (msg: string) => void;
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

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PipelineLedgerView({
  initialShowSaleForm = false,
  prefillDescription = "",
  onNotify,
}: PipelineLedgerViewProps) {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showSaleForm, setShowSaleForm] = useState<boolean>(initialShowSaleForm);
  const [saleDate, setSaleDate] = useState<string>(todayIsoDate);
  const [saleAmount, setSaleAmount] = useState<string>("");
  const [salespersonName, setSalespersonName] = useState<string>("");
  const [saleDescription, setSaleDescription] = useState<string>(prefillDescription);
  const [saleFormError, setSaleFormError] = useState<string | null>(null);

  const recordsQuery = useSalesRecordsQuery(200);
  const forecastQuery = useRevenueForecastQuery(3);
  const performanceQuery = useSalesPerformanceQuery({ window: "all", start: "", end: "" }, 5);
  const createSaleMutation = useCreateSaleMutation();
  const seedSalesMutation = useSeedSampleSalesMutation();

  const salesRecords = recordsQuery.data ?? [];
  const forecast = forecastQuery.data ?? null;
  const performance = performanceQuery.data;

  useEffect(() => {
    setShowSaleForm(initialShowSaleForm);
  }, [initialShowSaleForm]);

  useEffect(() => {
    if (prefillDescription) {
      setSaleDescription(prefillDescription);
    }
  }, [prefillDescription]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return salesRecords;
    return salesRecords.filter(
      (rec) =>
        (rec.salesperson_name ?? "").toLowerCase().includes(q) ||
        (rec.description ?? "").toLowerCase().includes(q) ||
        rec.sale_date.includes(q)
    );
  }, [salesRecords, searchQuery]);

  const loggedMonthsCount = useMemo(
    () => new Set(salesRecords.map((r) => r.sale_date.slice(0, 7))).size,
    [salesRecords]
  );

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

  const handleSubmitSale = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaleFormError(null);
    const parsedAmount = Number(saleAmount);
    if (!saleDate) {
      setSaleFormError("Select a sale date.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSaleFormError("Enter a sale amount greater than 0.");
      return;
    }
    if (!salespersonName.trim()) {
      setSaleFormError("Enter the salesperson name.");
      return;
    }

    try {
      await createSaleMutation.mutateAsync({
        sale_date: saleDate,
        amount: parsedAmount,
        salesperson_name: salespersonName.trim(),
        description: saleDescription.trim() || null,
      });
      setSaleAmount("");
      setSaleDescription("");
      setShowSaleForm(false);
      onNotify("Closed sale recorded in Revenue Ledger.");
    } catch (err) {
      setSaleFormError(
        err instanceof Error ? err.message : "Unable to save sales record."
      );
    }
  };

  if (recordsQuery.isPending) {
    return (
      <div className="panel panel-body">
        <div className="skeleton" style={{ height: 280, width: "100%" }} />
      </div>
    );
  }

  return (
    <section className="panel" aria-label="Closed sales revenue ledger">
      <div className="panel-header" style={{ flexWrap: "wrap" }}>
        <div>
          <h2 className="panel-title">Closed Sales &amp; Revenue Ledger</h2>
          <p className="panel-subtitle">
            Booked revenue feeding Linear Regression forecasts and salesperson rankings
          </p>
        </div>

        <div className="rp-toolbar-actions">
          <div style={{ position: "relative" }}>
            <SearchIcon
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--ink-muted)",
                pointerEvents: "none",
              }}
            />
            <input
              type="search"
              className="form-input"
              style={{ paddingLeft: 30, minWidth: 210, height: 34 }}
              placeholder="Filter rep, description, date..."
              aria-label="Filter sales records"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {salesRecords.length === 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={seedSalesMutation.isPending}
              onClick={() => void handleSeedSampleSales()}
            >
              {seedSalesMutation.isPending
                ? "Loading sample history..."
                : "Load 6-month sample sales"}
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setShowSaleForm((prev) => !prev);
              setSaleFormError(null);
            }}
          >
            <PlusIcon size={13} />
            {showSaleForm ? "Close sale form" : "Record closed sale"}
          </button>
        </div>
      </div>

      <div className="revenue-ledger-split">
        <aside className="revenue-ledger-summary">
          <div className="ledger-row">
            <div>
              <div className="ledger-row-label">Booked revenue</div>
              <div className="ledger-row-sub">
                {performance ? `${performance.total_sales} closed deals` : "0 deals"}
              </div>
            </div>
            <div className="ledger-row-value tabular">
              {performance ? formatCompactCurrency(performance.total_revenue) : "$0"}
            </div>
          </div>

          <div className="ledger-row">
            <div>
              <div className="ledger-row-label">3-month forecast</div>
              <div className="ledger-row-sub">
                {forecast
                  ? `${forecast.model} (${forecast.historical_data.length} mo)`
                  : `${loggedMonthsCount}/3 months required`}
              </div>
            </div>
            <div className="ledger-row-value is-accent tabular">
              {forecast
                ? formatCompactCurrency(forecast.total_predicted_revenue)
                : "Pending"}
            </div>
          </div>

          <div className="ledger-row">
            <div>
              <div className="ledger-row-label">Top closer</div>
              <div className="ledger-row-sub">
                {performance
                  ? `${performance.total_salespeople} active salesperson(s)`
                  : "No closers logged"}
              </div>
            </div>
            <div
              style={{
                fontWeight: 700,
                fontSize: "var(--text-sm)",
                color: "var(--signal-positive)",
                textAlign: "right",
              }}
            >
              {performance?.top_performer ?? "—"}
            </div>
          </div>
        </aside>

        <div style={{ minWidth: 0 }}>
          {showSaleForm && (
            <form className="sale-entry-form" onSubmit={(e) => void handleSubmitSale(e)}>
              <div className="sale-entry-grid">
                <label className="form-field">
                  <span className="form-label">Sale date</span>
                  <input
                    type="date"
                    className="form-input"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">Amount (USD)</span>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    className="form-input"
                    placeholder="25000"
                    value={saleAmount}
                    onChange={(e) => setSaleAmount(e.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">Salesperson</span>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Priya Sharma"
                    value={salespersonName}
                    onChange={(e) => setSalespersonName(e.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span className="form-label">Description (optional)</span>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Annual enterprise subscription"
                    value={saleDescription}
                    onChange={(e) => setSaleDescription(e.target.value)}
                  />
                </label>
              </div>

              {saleFormError && (
                <div className="alert-banner alert-error" role="alert" style={{ marginTop: 10 }}>
                  <span>{saleFormError}</span>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowSaleForm(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={createSaleMutation.isPending}
                >
                  {createSaleMutation.isPending ? "Saving..." : "Save sale record"}
                </button>
              </div>
            </form>
          )}

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sale date</th>
                  <th>Salesperson</th>
                  <th>Description</th>
                  <th style={{ textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: 32, color: "var(--ink-secondary)" }}>
                      {salesRecords.length === 0
                        ? "No closed sales recorded yet. Click 'Record closed sale' or load sample history to power revenue forecasting."
                        : "No sales records match your search."}
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((rec) => (
                    <tr key={rec.id}>
                      <td className="mono" style={{ fontSize: "var(--text-xs)", whiteSpace: "nowrap" }}>
                        {rec.sale_date}
                      </td>
                      <td style={{ fontWeight: 600 }}>
                        {rec.salesperson_name || "Unassigned"}
                      </td>
                      <td style={{ color: "var(--ink-secondary)" }}>
                        {rec.description || "—"}
                      </td>
                      <td className="tabular" style={{ textAlign: "right", fontWeight: 700 }}>
                        {formatFullCurrency(rec.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
