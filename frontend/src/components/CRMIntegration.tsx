import { useState, useCallback, useEffect, useMemo } from "react";
import { api } from "../api/client";
import type {
  CRMStatusResponse,
  CRMSyncDirection,
  CRMSyncLogRecord,
  CRMSyncResponse,
  Lead,
} from "../types/sales";
import {
  CloudIcon,
  DatabaseIcon,
  LinkIcon,
  RefreshIcon,
  SearchIcon,
} from "./Icons";

interface CRMIntegrationProps {
  leads: Lead[];
  onSyncComplete: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const CRM_PROVIDERS = [{ value: "hubspot", label: "HubSpot CRM" }] as const;

type CRMProviderValue = (typeof CRM_PROVIDERS)[number]["value"];

const SYNC_DIRECTIONS: ReadonlyArray<{
  value: CRMSyncDirection;
  label: string;
  description: string;
  buttonLabel: string;
}> = [
  {
    value: "pull",
    label: "Pull from HubSpot (HubSpot → Leads)",
    description:
      "Import HubSpot contacts into your local leads database and update matching emails.",
    buttonLabel: "Pull Contacts",
  },
  {
    value: "push",
    label: "Push to HubSpot (Leads → HubSpot)",
    description:
      "Create or update HubSpot contacts from your local leads using email matching.",
    buttonLabel: "Push Leads to HubSpot",
  },
  {
    value: "bidirectional",
    label: "Two-Way Sync (Pull & Push)",
    description:
      "Reconcile both sides: pull new HubSpot contacts, push new local leads, and keep newer updates.",
    buttonLabel: "Run Two-Way Sync",
  },
];

function formatTimestamp(raw: string): string {
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}Z`;
  return new Date(normalized).toLocaleString();
}

function getSyncBadgeStyle(status: string): {
  background: string;
  color: string;
  borderColor: string;
} {
  if (status === "completed") {
    return {
      background: "var(--signal-positive-bg)",
      color: "var(--signal-positive)",
      borderColor: "var(--signal-positive-border)",
    };
  }
  if (status === "skipped") {
    return {
      background: "var(--signal-caution-bg)",
      color: "var(--signal-caution)",
      borderColor: "var(--signal-caution-border)",
    };
  }
  return {
    background: "var(--signal-critical-bg)",
    color: "var(--signal-critical)",
    borderColor: "var(--signal-critical-border)",
  };
}

export function CRMIntegration({
  leads,
  onSyncComplete,
  onNotify,
}: CRMIntegrationProps) {
  const [provider, setProvider] = useState<CRMProviderValue>("hubspot");
  const [direction, setDirection] = useState<CRMSyncDirection>("bidirectional");
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pushingLeadIds, setPushingLeadIds] = useState<Record<number, boolean>>(
    {}
  );
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [status, setStatus] = useState<CRMStatusResponse | null>(null);
  const [logs, setLogs] = useState<CRMSyncLogRecord[]>([]);
  const [lastSync, setLastSync] = useState<CRMSyncResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leadFilter, setLeadFilter] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<number[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await api.getCRMStatus(provider);
      setStatus(res);
    } catch {
      setStatus(null);
    }
  }, [provider]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const entries = await api.getCRMLogs(provider, 50);
      setLogs(entries);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }, [provider]);

  useEffect(() => {
    void loadStatus();
    void loadLogs();
  }, [loadStatus, loadLogs]);

  const handleConnect = useCallback(async () => {
    setError(null);
    setConnecting(true);
    try {
      await api.connectCRM(provider);
      setLastSync(null);
      await Promise.all([loadStatus(), loadLogs()]);
      onNotify(`Connected to ${provider}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to CRM.");
    } finally {
      setConnecting(false);
    }
  }, [provider, loadStatus, loadLogs, onNotify]);

  const handleDisconnect = useCallback(async () => {
    setError(null);
    setDisconnecting(true);
    try {
      await api.disconnectCRM(provider);
      await loadStatus();
      onNotify(`Disconnected from ${provider}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to disconnect from CRM."
      );
    } finally {
      setDisconnecting(false);
    }
  }, [provider, loadStatus, onNotify]);

  const handleSync = useCallback(async () => {
    setError(null);
    setSyncing(true);
    try {
      const res = await api.syncCRM(provider, direction);
      setLastSync(res);
      await Promise.all([loadStatus(), loadLogs(), onSyncComplete()]);
      const skippedSuffix = res.skipped ? `, ${res.skipped} skipped` : "";
      onNotify(
        `${res.message}: ${res.created} created, ${res.updated} updated${skippedSuffix}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "CRM sync failed.");
    } finally {
      setSyncing(false);
    }
  }, [provider, direction, loadStatus, loadLogs, onSyncComplete, onNotify]);

  const handlePushLeads = useCallback(
    async (leadIds: number[], label: string) => {
      if (leadIds.length === 0) return;
      setError(null);
      setPushingLeadIds((prev) => {
        const next = { ...prev };
        for (const id of leadIds) next[id] = true;
        return next;
      });
      try {
        const res = await api.syncCRM(provider, "push", leadIds);
        setLastSync(res);
        await Promise.all([loadStatus(), loadLogs(), onSyncComplete()]);
        setSelectedLeadIds((prev) => prev.filter((id) => !leadIds.includes(id)));
        const skippedSuffix = res.skipped ? `, ${res.skipped} skipped` : "";
        onNotify(
          `${label}: ${res.created} created, ${res.updated} updated${skippedSuffix}.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to push leads.");
      } finally {
        setPushingLeadIds((prev) => {
          const next = { ...prev };
          for (const id of leadIds) delete next[id];
          return next;
        });
      }
    },
    [provider, loadStatus, loadLogs, onSyncComplete, onNotify]
  );

  const isConnected = status?.is_connected ?? false;
  const activeDirectionMeta =
    SYNC_DIRECTIONS.find((d) => d.value === direction) ?? SYNC_DIRECTIONS[0];

  const eligibleLeads = useMemo(
    () => leads.filter((l) => Boolean(l.email?.trim())),
    [leads]
  );

  const validSelectedLeadIds = useMemo(() => {
    const eligibleSet = new Set(eligibleLeads.map((l) => l.id));
    return selectedLeadIds.filter((id) => eligibleSet.has(id));
  }, [eligibleLeads, selectedLeadIds]);

  const filteredLeads = useMemo(() => {
    const q = leadFilter.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (lead) =>
        lead.company_name.toLowerCase().includes(q) ||
        (lead.contact_person ?? "").toLowerCase().includes(q) ||
        (lead.email ?? "").toLowerCase().includes(q) ||
        lead.industry.toLowerCase().includes(q)
    );
  }, [leads, leadFilter]);

  const filteredEligibleIds = useMemo(
    () =>
      filteredLeads
        .filter((l) => Boolean(l.email?.trim()))
        .map((l) => l.id),
    [filteredLeads]
  );

  const allFilteredSelected =
    filteredEligibleIds.length > 0 &&
    filteredEligibleIds.every((id) => validSelectedLeadIds.includes(id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedLeadIds(
        validSelectedLeadIds.filter((id) => !filteredEligibleIds.includes(id))
      );
    } else {
      setSelectedLeadIds(
        Array.from(new Set([...validSelectedLeadIds, ...filteredEligibleIds]))
      );
    }
  };

  const toggleSelectLead = (leadId: number) => {
    setSelectedLeadIds(
      validSelectedLeadIds.includes(leadId)
        ? validSelectedLeadIds.filter((id) => id !== leadId)
        : [...validSelectedLeadIds, leadId]
    );
  };

  const anyBusy =
    syncing || connecting || disconnecting || Object.keys(pushingLeadIds).length > 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <section className="panel" aria-label="CRM Integration">
        <div className="panel-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <DatabaseIcon size={18} style={{ color: "var(--accent-ink)" }} />
            <div>
              <h3 className="panel-title">HubSpot Contact Synchronization</h3>
              <p className="panel-subtitle">
                Pull contacts from HubSpot into Leads, push local leads back to
                HubSpot, or run conflict-aware two-way sync.
              </p>
            </div>
          </div>
        </div>

        <div
          className="panel-body"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: 18,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-field">
              <span className="form-label">CRM Provider</span>
              <select
                className="form-select"
                value={provider}
                onChange={(e) => setProvider(e.target.value as CRMProviderValue)}
              >
                {CRM_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <span className="form-label">Sync Direction</span>
              <select
                className="form-select"
                aria-label="Sync Direction"
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value as CRMSyncDirection)
                }
              >
                {SYNC_DIRECTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--ink-secondary)",
                }}
              >
                {activeDirectionMeta.description}
              </span>
            </div>

            <div className="form-field">
              <span className="form-label">Authentication</span>
              <span
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--ink-muted)",
                }}
              >
                HubSpot is authenticated with the server-side{" "}
                <code>HUBSPOT_SERVICE_KEY</code>.
              </span>
            </div>

            {error && (
              <div className="alert-banner alert-error" role="alert">
                <span>{error}</span>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={anyBusy}
                onClick={handleConnect}
              >
                {connecting ? (
                  <>
                    <RefreshIcon
                      size={14}
                      style={{ animation: "spin 1s linear infinite" }}
                    />
                    Connecting...
                  </>
                ) : (
                  <>
                    <LinkIcon size={15} />
                    {isConnected ? "Reconnect CRM" : "Connect CRM"}
                  </>
                )}
              </button>

              {isConnected && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={anyBusy}
                  onClick={handleDisconnect}
                >
                  {disconnecting ? "Disconnecting..." : "Disconnect"}
                </button>
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: 14,
                borderRadius: "var(--radius-md)",
                background: isConnected
                  ? "var(--signal-positive-bg)"
                  : "var(--bg-surface-subtle)",
                border: `1px solid ${
                  isConnected
                    ? "var(--signal-positive-border)"
                    : "var(--border-hairline)"
                }`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: isConnected
                      ? "var(--signal-positive)"
                      : "var(--ink-muted)",
                  }}
                />
                <div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: "var(--text-sm)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    {provider.toUpperCase()} Connection
                  </div>
                  <div
                    style={{
                      fontSize: "var(--text-xs)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {isConnected ? "Connected" : "Not connected"}
                  </div>
                </div>
              </div>

              <span
                className="mono"
                style={{ fontSize: "var(--text-xs)", color: "var(--ink-muted)" }}
              >
                {eligibleLeads.length}/{leads.length} leads sync-ready
              </span>
            </div>

            {status?.connected_at && isConnected && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 16,
                  fontSize: "var(--text-xs)",
                  color: "var(--ink-secondary)",
                }}
              >
                <div>
                  <span style={{ fontWeight: 600 }}>Connected:</span>{" "}
                  {formatTimestamp(status.connected_at)}
                </div>
                {status.last_synced_at && (
                  <div>
                    <span style={{ fontWeight: 600 }}>Last synced:</span>{" "}
                    {formatTimestamp(status.last_synced_at)}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!isConnected || anyBusy}
                onClick={handleSync}
              >
                {syncing ? (
                  <>
                    <RefreshIcon
                      size={14}
                      style={{ animation: "spin 1s linear infinite" }}
                    />
                    Syncing...
                  </>
                ) : (
                  <>
                    <CloudIcon size={15} />
                    {activeDirectionMeta.buttonLabel}
                  </>
                )}
              </button>

              {!isConnected && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setError("Connect to HubSpot first before syncing.");
                  }}
                >
                  Connect first
                </button>
              )}
            </div>

            {lastSync && (
              <div
                style={{
                  padding: 12,
                  borderRadius: "var(--radius-md)",
                  background: "var(--bg-surface-subtle)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 16,
                    fontSize: "var(--text-xs)",
                    color: "var(--ink-secondary)",
                    marginBottom: 6,
                  }}
                >
                  <div>
                    <div style={{ color: "var(--ink-muted)" }}>Total</div>
                    <div
                      style={{ fontWeight: 700, color: "var(--ink-primary)" }}
                    >
                      {lastSync.total_contacts}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--ink-muted)" }}>Created</div>
                    <div
                      style={{
                        fontWeight: 700,
                        color: "var(--signal-positive)",
                      }}
                    >
                      {lastSync.created}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--ink-muted)" }}>Updated</div>
                    <div style={{ fontWeight: 700, color: "var(--accent-ink)" }}>
                      {lastSync.updated}
                    </div>
                  </div>
                  {typeof lastSync.skipped === "number" &&
                    lastSync.skipped > 0 && (
                      <div>
                        <div style={{ color: "var(--ink-muted)" }}>Skipped</div>
                        <div
                          style={{ fontWeight: 700, color: "var(--ink-muted)" }}
                        >
                          {lastSync.skipped}
                        </div>
                      </div>
                    )}
                </div>
                {lastSync.pulled && lastSync.pushed && (
                  <div
                    style={{
                      fontSize: "var(--text-xs)",
                      color: "var(--ink-secondary)",
                      marginBottom: 4,
                    }}
                  >
                    Pulled {lastSync.pulled.created} new /{" "}
                    {lastSync.pulled.updated} updated · Pushed{" "}
                    {lastSync.pushed.created} new / {lastSync.pushed.updated}{" "}
                    updated
                    {lastSync.pushed.skipped
                      ? ` (${lastSync.pushed.skipped} skipped)`
                      : ""}
                  </div>
                )}
                <div
                  style={{
                    fontSize: "var(--text-xs)",
                    color: "var(--ink-muted)",
                  }}
                >
                  {lastSync.message}
                </div>
              </div>
            )}

            {!isConnected && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  padding: 16,
                  border: "1px dashed var(--border-hairline)",
                  borderRadius: "var(--radius-md)",
                  background: "var(--bg-surface-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <CloudIcon size={14} style={{ color: "var(--ink-muted)" }} />
                  <span
                    style={{
                      fontSize: "var(--text-sm)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    Configure a HubSpot private app token as{" "}
                    <code>HUBSPOT_SERVICE_KEY</code> on the server. Get one at{" "}
                    <a
                      href="https://developers.hubspot.com/docs/apps/private-apps"
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        color: "var(--accent-ink)",
                        textDecoration: "underline",
                      }}
                    >
                      developers.hubspot.com
                    </a>
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "var(--text-xs)",
                    color: "var(--ink-muted)",
                  }}
                >
                  Requires <code>crm.objects.contacts.read</code> and{" "}
                  <code>crm.objects.contacts.write</code> scopes.
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Selective Push to HubSpot Table */}
      <section className="panel" aria-label="Local Leads HubSpot Sync">
        <div className="panel-header" style={{ flexWrap: "wrap" }}>
          <div>
            <h3 className="panel-title">Local Leads → HubSpot</h3>
            <p className="panel-subtitle">
              Push individual or selected leads back into HubSpot. Leads without
              an email address are skipped.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
                style={{ paddingLeft: 30, minWidth: 220 }}
                placeholder="Filter leads..."
                aria-label="Filter leads for HubSpot sync"
                value={leadFilter}
                onChange={(e) => setLeadFilter(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!isConnected || validSelectedLeadIds.length === 0 || anyBusy}
              onClick={() =>
                void handlePushLeads(
                  validSelectedLeadIds,
                  `Pushed ${validSelectedLeadIds.length} selected lead(s)`
                )
              }
            >
              <CloudIcon size={14} />
              Push Selected ({validSelectedLeadIds.length})
            </button>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}>
                  <input
                    type="checkbox"
                    aria-label="Select all eligible leads"
                    checked={allFilteredSelected}
                    disabled={filteredEligibleIds.length === 0}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>Company</th>
                <th>Contact</th>
                <th>Email</th>
                <th>Stage</th>
                <th>Sync Readiness</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      textAlign: "center",
                      color: "var(--ink-muted)",
                      padding: 24,
                    }}
                  >
                    {leads.length === 0
                      ? "No local leads yet. Pull contacts from HubSpot or add a prospect."
                      : "No leads match your filter."}
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const hasEmail = Boolean(lead.email?.trim());
                  const isPushingThis = Boolean(pushingLeadIds[lead.id]);
                  return (
                    <tr key={lead.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${lead.company_name}`}
                          checked={validSelectedLeadIds.includes(lead.id)}
                          disabled={!hasEmail}
                          onChange={() => toggleSelectLead(lead.id)}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {lead.company_name}
                        </div>
                        <div
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {lead.industry}
                        </div>
                      </td>
                      <td>{lead.contact_person || "—"}</td>
                      <td className="mono" style={{ fontSize: "var(--text-xs)" }}>
                        {lead.email || "—"}
                      </td>
                      <td>
                        <span
                          className={`stage-badge stage-${lead.status.toLowerCase().replace(/\s+/g, "-")}`}
                        >
                          {lead.status}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: "var(--text-xs)",
                            color: hasEmail
                              ? "var(--signal-positive)"
                              : "var(--signal-caution)",
                            fontWeight: 600,
                          }}
                        >
                          {hasEmail ? "Ready" : "Missing email"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={!isConnected || !hasEmail || anyBusy}
                          onClick={() =>
                            void handlePushLeads(
                              [lead.id],
                              `Pushed ${lead.company_name}`
                            )
                          }
                        >
                          {isPushingThis ? (
                            <>
                              <RefreshIcon
                                size={12}
                                style={{
                                  animation: "spin 1s linear infinite",
                                }}
                              />
                              Pushing...
                            </>
                          ) : (
                            "Push to HubSpot"
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sync Activity History */}
      <section className="panel" aria-label="CRM Sync History">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Sync History</h3>
            <p className="panel-subtitle">
              Recent pull, push, and two-way synchronization events recorded in
              the database.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loadingLogs}
            onClick={() => void loadLogs()}
          >
            <RefreshIcon
              size={13}
              style={
                loadingLogs
                  ? { animation: "spin 1s linear infinite" }
                  : undefined
              }
            />
            Refresh Logs
          </button>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Lead / Contact</th>
                <th>Status</th>
                <th>Stage</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    style={{
                      textAlign: "center",
                      color: "var(--ink-muted)",
                      padding: 24,
                    }}
                  >
                    No sync activity recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const badgeStyle = getSyncBadgeStyle(entry.sync_status);
                  const stageText =
                    entry.previous_stage &&
                    entry.current_stage &&
                    entry.previous_stage !== entry.current_stage
                      ? `${entry.previous_stage} → ${entry.current_stage}`
                      : entry.current_stage || "—";

                  return (
                    <tr key={entry.id}>
                      <td
                        className="mono"
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--ink-secondary)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {entry.company_name || `Lead #${entry.lead_id ?? "—"}`}
                        </div>
                        <div
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {entry.email || entry.contact_person || "—"}
                        </div>
                      </td>
                      <td>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            padding: "2px 8px",
                            borderRadius: "var(--radius-pill)",
                            fontSize: "var(--text-xs)",
                            fontWeight: 600,
                            border: "1px solid",
                            ...badgeStyle,
                          }}
                        >
                          {entry.sync_status}
                        </span>
                      </td>
                      <td style={{ fontSize: "var(--text-xs)" }}>
                        {stageText}
                      </td>
                      <td
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        {entry.message || "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
