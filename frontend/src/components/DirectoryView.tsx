import { useEffect, useMemo, useState, type DragEvent } from "react";
import {
  LEAD_STATUSES,
  type Lead,
  type LeadIntelligenceBundle,
} from "../types/sales";
import {
  AnalysisPulseIcon,
  ArrowRightIcon,
  DownloadIcon,
  EditIcon,
  EmptySignalIllustration,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "./Icons";

export type DirectoryDisplayMode = "board" | "table";

interface DirectoryViewProps {
  leads: Lead[];
  intelligence: Record<number, LeadIntelligenceBundle>;
  analyzingLeadIds: Record<number, boolean>;
  initialStageFilter?: string;
  initialDisplayMode?: DirectoryDisplayMode;
  onOpenLead: (leadId: number) => void;
  onEditLead: (lead: Lead) => void;
  onDeleteLead: (lead: Lead) => Promise<void>;
  onUpdateStage: (leadId: number, status: string) => Promise<void>;
  onRunQuickAnalysis: (leadId: number) => Promise<void>;
  onLogClosedSale: (lead: Lead) => void;
  onOpenCreateDrawer: () => void;
}

type SortKey = "company" | "stage" | "analysis" | "score" | "probability";

const STAGE_DOT_COLOR: Record<string, string> = {
  New: "var(--signal-neutral)",
  Contacted: "var(--signal-info)",
  Qualified: "var(--accent)",
  Proposal: "var(--signal-caution)",
  Won: "var(--signal-positive)",
  Lost: "var(--signal-critical)",
};

function escapeCsv(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function stageClass(status: string): string {
  return `stage-badge stage-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

function priorityClass(priority: string): string {
  const norm = priority.toLowerCase();
  if (norm === "high") return "priority-badge priority-high";
  if (norm === "medium") return "priority-badge priority-medium";
  return "priority-badge priority-low";
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function DirectoryView({
  leads,
  intelligence,
  analyzingLeadIds,
  initialStageFilter = "All",
  initialDisplayMode = "board",
  onOpenLead,
  onEditLead,
  onDeleteLead,
  onUpdateStage,
  onRunQuickAnalysis,
  onLogClosedSale,
  onOpenCreateDrawer,
}: DirectoryViewProps) {
  const [displayMode, setDisplayMode] =
    useState<DirectoryDisplayMode>(initialDisplayMode);
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState(initialStageFilter);
  const [industry, setIndustry] = useState("All");
  const [sortKey, setSortKey] = useState<SortKey>("probability");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [draggedLeadId, setDraggedLeadId] = useState<number | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [updatingLeadId, setUpdatingLeadId] = useState<number | null>(null);

  useEffect(() => {
    setStageFilter(initialStageFilter);
  }, [initialStageFilter]);

  useEffect(() => {
    setDisplayMode(initialDisplayMode);
  }, [initialDisplayMode]);

  const industries = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.industry.trim()) set.add(l.industry.trim());
    });
    return ["All", ...Array.from(set).sort()];
  }, [leads]);

  const baseFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((lead) => {
      if (industry !== "All" && lead.industry !== industry) return false;
      if (!q) return true;
      return (
        lead.company_name.toLowerCase().includes(q) ||
        lead.industry.toLowerCase().includes(q) ||
        (lead.contact_person ?? "").toLowerCase().includes(q) ||
        (lead.email ?? "").toLowerCase().includes(q) ||
        (lead.location ?? "").toLowerCase().includes(q) ||
        (lead.technology_stack ?? "").toLowerCase().includes(q)
      );
    });
  }, [leads, query, industry]);

  const filteredTableLeads = useMemo(() => {
    const stageMatched =
      stageFilter === "All"
        ? baseFiltered
        : baseFiltered.filter((l) => l.status === stageFilter);

    return [...stageMatched].sort((a, b) => {
      const ia = intelligence[a.id];
      const ib = intelligence[b.id];
      let cmp = 0;

      if (sortKey === "company") {
        cmp = a.company_name.localeCompare(b.company_name);
      } else if (sortKey === "stage") {
        cmp = a.status.localeCompare(b.status);
      } else if (sortKey === "analysis") {
        cmp =
          (ia?.analysis?.qualification_score ?? -1) -
          (ib?.analysis?.qualification_score ?? -1);
      } else if (sortKey === "score") {
        cmp = (ia?.score?.total_score ?? -1) - (ib?.score?.total_score ?? -1);
      } else {
        cmp =
          (ia?.score?.conversation_probability ?? -1) -
          (ib?.score?.conversation_probability ?? -1);
      }

      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [baseFiltered, intelligence, stageFilter, sortKey, sortDir]);

  const toggleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "company" || nextKey === "stage" ? "asc" : "desc");
    }
  };

  const handleMoveStage = async (lead: Lead, nextStage: string) => {
    if (lead.status === nextStage) return;
    setUpdatingLeadId(lead.id);
    try {
      await onUpdateStage(lead.id, nextStage);
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const handleDragStart = (event: DragEvent<HTMLElement>, leadId: number) => {
    setDraggedLeadId(leadId);
    event.dataTransfer.setData("text/plain", String(leadId));
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDragOverColumn = (event: DragEvent<HTMLElement>, stage: string) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  };

  const handleDropOnColumn = async (
    event: DragEvent<HTMLElement>,
    targetStage: string
  ) => {
    event.preventDefault();
    const rawId = event.dataTransfer.getData("text/plain");
    const leadId = draggedLeadId ?? (rawId ? Number(rawId) : null);
    setDraggedLeadId(null);
    setDragOverStage(null);
    if (!leadId || !Number.isFinite(leadId)) return;
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.status === targetStage) return;
    await handleMoveStage(lead, targetStage);
  };

  const handleConfirmDelete = async (lead: Lead) => {
    if (!window.confirm(`Delete ${lead.company_name} from the database?`)) {
      return;
    }
    setDeletingId(lead.id);
    try {
      await onDeleteLead(lead);
    } finally {
      setDeletingId(null);
    }
  };

  const exportCsv = () => {
    const rowsToExport =
      displayMode === "table" ? filteredTableLeads : baseFiltered;
    const headers = [
      "ID",
      "Company",
      "Industry",
      "Stage",
      "Contact",
      "Email",
      "Location",
      "Employees",
      "AI Qualification",
      "Lead Score",
      "Priority",
      "ML Conversion Prob %",
    ];
    const rows = rowsToExport.map((lead) => {
      const intel = intelligence[lead.id];
      return [
        lead.id,
        lead.company_name,
        lead.industry,
        lead.status,
        lead.contact_person,
        lead.email,
        lead.location,
        lead.employee_count,
        intel?.analysis?.qualification_score ?? "",
        intel?.score?.total_score ?? "",
        intel?.score?.priority ?? "",
        intel?.score?.conversation_probability ?? "",
      ]
        .map(escapeCsv)
        .join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `salesgenie-prospects-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="panel" aria-label="Prospect directory and deal stage pipeline">
      <div className="rp-toolbar">
        <div>
          <h2 className="panel-title">Prospect Directory &amp; Deal Stage Pipeline</h2>
          <p className="panel-subtitle">
            Drag deals across stages, inspect AI/ML qualification, search, or export{" "}
            <span className="tabular">{leads.length}</span> accounts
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
              style={{ paddingLeft: 30, minWidth: 220, height: 34 }}
              placeholder="Filter company, contact, stack..."
              aria-label="Filter prospects"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by industry"
            className="form-select"
            style={{ width: 175, height: 34, padding: "0 10px" }}
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
          >
            {industries.map((ind) => (
              <option key={ind} value={ind}>
                {ind === "All" ? "All industries" : ind}
              </option>
            ))}
          </select>

          <div className="panel-tabs" role="tablist" aria-label="Directory display mode">
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === "board"}
              className={`panel-tab ${displayMode === "board" ? "is-active" : ""}`}
              onClick={() => setDisplayMode("board")}
            >
              Stage Board
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === "table"}
              className={`panel-tab ${displayMode === "table" ? "is-active" : ""}`}
              onClick={() => setDisplayMode("table")}
            >
              Table ({filteredTableLeads.length})
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={exportCsv}
            disabled={baseFiltered.length === 0}
          >
            <DownloadIcon size={14} />
            Export CSV
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenCreateDrawer}
          >
            <PlusIcon size={14} />
            New prospect
          </button>
        </div>
      </div>

      {leads.length === 0 ? (
        <div className="empty-state" style={{ padding: "40px 24px" }}>
          <EmptySignalIllustration />
          <h3 className="empty-state-title">No prospects in directory yet</h3>
          <p className="empty-state-desc">
            Add a prospect or sync contacts from HubSpot to organize accounts across your
            six sales stages.
          </p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenCreateDrawer}
            >
              <PlusIcon size={15} />
              Add first prospect
            </button>
          </div>
        </div>
      ) : displayMode === "board" ? (
        <div className="pipeline-board-scroll">
          <div className="pipeline-board">
            {LEAD_STATUSES.map((stage) => {
              const columnLeads = baseFiltered.filter((l) => l.status === stage);
              const scoredInCol = columnLeads
                .map((l) => intelligence[l.id]?.score?.conversation_probability)
                .filter((p): p is number => typeof p === "number");
              const avgProb =
                scoredInCol.length > 0
                  ? scoredInCol.reduce((a, b) => a + b, 0) / scoredInCol.length
                  : null;
              const isDropTarget = dragOverStage === stage;

              return (
                <section
                  key={stage}
                  aria-label={`${stage} stage column`}
                  className={`pipeline-column ${isDropTarget ? "is-drop-target" : ""}`}
                  onDragOver={(e) => handleDragOverColumn(e, stage)}
                  onDragLeave={() => {
                    if (dragOverStage === stage) setDragOverStage(null);
                  }}
                  onDrop={(e) => void handleDropOnColumn(e, stage)}
                >
                  <header className="pipeline-col-header">
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: STAGE_DOT_COLOR[stage] ?? "var(--ink-muted)",
                          flexShrink: 0,
                        }}
                      />
                      <span className="pipeline-col-title">{stage}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {avgProb !== null && (
                        <span
                          className="tabular"
                          style={{ fontSize: "11px", color: "var(--ink-muted)" }}
                          title="Mean ML conversion probability in stage"
                        >
                          {avgProb.toFixed(0)}%
                        </span>
                      )}
                      <span className="pipeline-col-count tabular">
                        {columnLeads.length}
                      </span>
                    </div>
                  </header>

                  <div className="pipeline-col-body">
                    {columnLeads.length === 0 ? (
                      <div className="pipeline-col-empty">Drop deal here</div>
                    ) : (
                      columnLeads.map((lead) => {
                        const intel = intelligence[lead.id];
                        const score = intel?.score ?? null;
                        const analysis = intel?.analysis ?? null;
                        const prob = score?.conversation_probability;
                        const isAnalyzing = Boolean(analyzingLeadIds[lead.id]);
                        const isMoving = updatingLeadId === lead.id;

                        return (
                          <article
                            key={lead.id}
                            draggable
                            onDragStart={(e) => handleDragStart(e, lead.id)}
                            onDragEnd={() => {
                              setDraggedLeadId(null);
                              setDragOverStage(null);
                            }}
                            className={`pipeline-deal-card ${
                              draggedLeadId === lead.id ? "is-dragging" : ""
                            }`}
                          >
                            <div className="pipeline-deal-top">
                              <button
                                type="button"
                                className="pipeline-deal-title-btn"
                                onClick={() => onOpenLead(lead.id)}
                              >
                                <span className="pipeline-deal-monogram">
                                  {getInitials(lead.company_name)}
                                </span>
                                <span style={{ minWidth: 0 }}>
                                  <span className="pipeline-deal-name">
                                    {lead.company_name}
                                  </span>
                                  <span className="pipeline-deal-meta">
                                    {lead.industry}
                                  </span>
                                </span>
                              </button>

                              <div style={{ display: "inline-flex", gap: 2, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ width: 24, height: 24, padding: 0 }}
                                  aria-label={`Edit ${lead.company_name}`}
                                  onClick={() => onEditLead(lead)}
                                >
                                  <EditIcon size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ width: 24, height: 24, padding: 0 }}
                                  aria-label={`Delete ${lead.company_name}`}
                                  disabled={deletingId === lead.id}
                                  onClick={() => void handleConfirmDelete(lead)}
                                >
                                  <TrashIcon size={12} />
                                </button>
                              </div>
                            </div>

                            <div className="pipeline-deal-contact">
                              {lead.contact_person || lead.email || "No contact set"}
                              {lead.location ? ` · ${lead.location}` : ""}
                            </div>

                            <div className="pipeline-deal-signals">
                              {typeof prob === "number" ? (
                                <div className="pipeline-deal-prob">
                                  <span className="tabular" style={{ fontWeight: 700 }}>
                                    {prob.toFixed(0)}% ML
                                  </span>
                                  <span className={priorityClass(score!.priority)}>
                                    {score!.priority}
                                  </span>
                                </div>
                              ) : analysis ? (
                                <span
                                  className="tabular"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--ink-secondary)",
                                    fontWeight: 600,
                                  }}
                                >
                                  Intel {analysis.qualification_score}/100
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ height: 24, padding: "0 6px" }}
                                  disabled={isAnalyzing}
                                  onClick={() =>
                                    void onRunQuickAnalysis(lead.id).catch(() => {})
                                  }
                                >
                                  <AnalysisPulseIcon size={12} />
                                  {isAnalyzing ? "Analyzing..." : "Analyze"}
                                </button>
                              )}

                              <button
                                type="button"
                                className="pipeline-deal-open"
                                onClick={() => onOpenLead(lead.id)}
                                title="Open in Account Workbench"
                              >
                                Workbench
                                <ArrowRightIcon size={11} />
                              </button>
                            </div>

                            <div className="pipeline-deal-footer">
                              <select
                                aria-label={`Move ${lead.company_name} stage`}
                                className="stage-select"
                                style={{ width: "100%", height: 26, fontSize: "11px" }}
                                disabled={isMoving}
                                value={lead.status}
                                onChange={(e) =>
                                  void handleMoveStage(lead, e.target.value)
                                }
                              >
                                {LEAD_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    Stage: {st}
                                  </option>
                                ))}
                              </select>

                              {lead.status === "Won" && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ width: "100%", height: 26, fontSize: "11px" }}
                                  onClick={() => onLogClosedSale(lead)}
                                >
                                  Log closed sale
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div>
          <div
            className="table-toolbar"
            style={{ borderTop: "1px solid var(--border-hairline)" }}
          >
            <div className="filter-pills" role="group" aria-label="Filter by pipeline stage">
              {["All", ...LEAD_STATUSES].map((st) => {
                const count =
                  st === "All"
                    ? baseFiltered.length
                    : baseFiltered.filter((l) => l.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    className={`filter-pill ${stageFilter === st ? "is-active" : ""}`}
                    onClick={() => setStageFilter(st)}
                  >
                    {st} <span className="tabular">({count})</span>
                  </button>
                );
              })}
            </div>
            <span
              className="tabular"
              style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}
            >
              Showing {filteredTableLeads.length} of {leads.length}
            </span>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="is-sortable" onClick={() => toggleSort("company")}>
                    Account {sortKey === "company" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                  <th>Contact &amp; Channels</th>
                  <th className="is-sortable" onClick={() => toggleSort("stage")}>
                    Stage {sortKey === "stage" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                  <th className="is-sortable" onClick={() => toggleSort("analysis")}>
                    AI Intel {sortKey === "analysis" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                  <th className="is-sortable" onClick={() => toggleSort("score")}>
                    Lead Score {sortKey === "score" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                  <th className="is-sortable" onClick={() => toggleSort("probability")}>
                    ML Conv. Prob. {sortKey === "probability" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTableLeads.map((lead) => {
                  const intel = intelligence[lead.id];
                  const analysis = intel?.analysis ?? null;
                  const score = intel?.score ?? null;
                  const isAnalyzing = Boolean(analyzingLeadIds[lead.id]);
                  const prob = score?.conversation_probability;
                  const probColor =
                    typeof prob === "number"
                      ? prob >= 70
                        ? "var(--signal-positive)"
                        : prob >= 45
                          ? "var(--accent)"
                          : "var(--signal-caution)"
                      : "var(--border-strong)";

                  return (
                    <tr key={lead.id}>
                      <td>
                        <button
                          type="button"
                          className="company-cell-btn"
                          onClick={() => onOpenLead(lead.id)}
                        >
                          <span className="company-monogram">
                            {getInitials(lead.company_name)}
                          </span>
                          <span>
                            <span className="company-cell-name" style={{ display: "block" }}>
                              {lead.company_name}
                            </span>
                            <span className="company-cell-sub">
                              {lead.industry}
                              {lead.location ? ` · ${lead.location}` : ""}
                            </span>
                          </span>
                        </button>
                      </td>

                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {lead.contact_person || "Unassigned contact"}
                        </div>
                        <div style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}>
                          {lead.email || lead.phone || "No email or phone"}
                        </div>
                      </td>

                      <td>
                        <select
                          aria-label={`Pipeline stage for ${lead.company_name}`}
                          className="stage-select"
                          value={lead.status}
                          onChange={(e) => void handleMoveStage(lead, e.target.value)}
                        >
                          {LEAD_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <div style={{ marginTop: 4 }}>
                          <span className={stageClass(lead.status)}>{lead.status}</span>
                        </div>
                      </td>

                      <td>
                        {isAnalyzing ? (
                          <span
                            style={{
                              fontSize: "var(--text-xs)",
                              color: "var(--accent-ink)",
                              fontWeight: 600,
                            }}
                          >
                            Running AI brief...
                          </span>
                        ) : analysis ? (
                          <div>
                            <span
                              className="tabular"
                              style={{ fontWeight: 700, color: "var(--ink-primary)" }}
                            >
                              {analysis.qualification_score}/100
                            </span>
                            <div style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}>
                              Brief saved
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => void onRunQuickAnalysis(lead.id).catch(() => {})}
                          >
                            <AnalysisPulseIcon size={13} />
                            Analyze
                          </button>
                        )}
                      </td>

                      <td>
                        {score ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span className="tabular" style={{ fontWeight: 700 }}>
                              {score.total_score}
                            </span>
                            <span className={priorityClass(score.priority)}>
                              {score.priority}
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}>
                            Not scored
                          </span>
                        )}
                      </td>

                      <td>
                        {typeof prob === "number" ? (
                          <div className="prob-meter">
                            <div className="prob-bar-track">
                              <div
                                className="prob-bar-fill"
                                style={{
                                  width: `${Math.max(4, Math.min(100, prob))}%`,
                                  backgroundColor: probColor,
                                }}
                              />
                            </div>
                            <span
                              className="tabular"
                              style={{ fontWeight: 700, minWidth: 44, textAlign: "right" }}
                            >
                              {prob.toFixed(1)}%
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}>
                            Awaiting 5-factor input
                          </span>
                        )}
                      </td>

                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          {lead.status === "Won" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onLogClosedSale(lead)}
                            >
                              Log sale
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenLead(lead.id)}
                          >
                            Workbench
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Edit ${lead.company_name}`}
                            onClick={() => onEditLead(lead)}
                          >
                            <EditIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Delete ${lead.company_name}`}
                            disabled={deletingId === lead.id}
                            onClick={() => void handleConfirmDelete(lead)}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredTableLeads.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      style={{ textAlign: "center", padding: 36, color: "var(--ink-secondary)" }}
                    >
                      No accounts match your current filters.{" "}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setStageFilter("All");
                          setIndustry("All");
                          setQuery("");
                        }}
                      >
                        Reset filters
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
