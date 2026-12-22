import { ArrowRight } from "lucide-react";
import { BrandEmblem } from "./Icons";
import { ThemeToggle } from "./ThemeToggle";
import type { WorkspaceView } from "../types/sales";

interface LandingPageProps {
  apiStatus: "checking" | "online" | "degraded";
  leadCount: number;
  scoredCount: number;
  analyzedCount: number;
  operatorEmail: string | null;
  onEnterWorkspace: (view?: WorkspaceView, operatorEmail?: string | null) => void;
  onOpenLogin: () => void;
}

const API_STATUS_COPY: Record<LandingPageProps["apiStatus"], string> = {
  online: "API online",
  checking: "Checking API",
  degraded: "Preview mode",
};

export function LandingPage({
  apiStatus,
  leadCount,
  scoredCount,
  analyzedCount,
  operatorEmail,
  onEnterWorkspace,
  onOpenLogin,
}: LandingPageProps) {
  return (
    <div className="minimal-landing">
      <header className="minimal-landing-header">
        <div className="minimal-landing-container minimal-landing-header-inner">
          <button
            type="button"
            className="minimal-landing-brand"
            onClick={() => onEnterWorkspace("dashboard")}
          >
            <BrandEmblem size={24} />
            <span className="minimal-landing-brand-name">SalesGenie AI</span>
          </button>

          <div className="minimal-landing-nav-actions">
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onOpenLogin}
            >
              {operatorEmail ? operatorEmail : "Sign In"}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onEnterWorkspace("dashboard")}
            >
              Open Dashboard
            </button>
          </div>
        </div>
      </header>

      <main className="minimal-landing-main">
        <div className="minimal-landing-container">
          <section className="minimal-landing-hero" aria-labelledby="landing-hero-title">
            <div className="minimal-landing-status mono">
              <span
                className={`minimal-landing-status-dot is-${apiStatus}`}
                aria-hidden="true"
              />
              <span>{API_STATUS_COPY[apiStatus]}</span>
              {operatorEmail && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{operatorEmail}</span>
                </>
              )}
            </div>

            <h1 id="landing-hero-title" className="minimal-landing-title">
              Calibrated revenue forecasts from live pipeline signals.
            </h1>

            <p className="minimal-landing-subtitle">
              Track B2B account readiness, score conversion likelihood with explainable
              weights, and project closed revenue in one focused workspace.
            </p>

            <div className="minimal-landing-cta">
              <button
                type="button"
                className="btn btn-primary minimal-landing-cta-primary"
                onClick={() => onEnterWorkspace("dashboard")}
              >
                Open Dashboard
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenLogin}
              >
                {operatorEmail ? "Switch Account" : "Sign In"}
              </button>
            </div>
          </section>

          <section
            className="minimal-landing-snapshot"
            aria-label="Live workspace overview"
          >
            <div className="minimal-landing-stat">
              <div className="minimal-landing-stat-value mono">{leadCount}</div>
              <div className="minimal-landing-stat-label">Pipeline Accounts</div>
              <p className="minimal-landing-stat-meta">
                Active B2B prospects synchronized across stages.
              </p>
              <button
                type="button"
                className="minimal-landing-link"
                onClick={() => onEnterWorkspace("directory")}
              >
                Prospect Directory
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>

            <div className="minimal-landing-stat">
              <div className="minimal-landing-stat-value mono">{analyzedCount}</div>
              <div className="minimal-landing-stat-label">AI Account Briefs</div>
              <p className="minimal-landing-stat-meta">
                Structured fit summaries and recommended next moves.
              </p>
              <button
                type="button"
                className="minimal-landing-link"
                onClick={() => onEnterWorkspace("workbench")}
              >
                Intelligence Workbench
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>

            <div className="minimal-landing-stat">
              <div className="minimal-landing-stat-value mono">{scoredCount}</div>
              <div className="minimal-landing-stat-label">ML Scored Leads</div>
              <p className="minimal-landing-stat-meta">
                Five-factor conversion probabilities tied to revenue.
              </p>
              <button
                type="button"
                className="minimal-landing-link"
                onClick={() => onEnterWorkspace("pipeline")}
              >
                Revenue Ledger
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </main>

      <footer className="minimal-landing-footer">
        <div className="minimal-landing-container minimal-landing-footer-inner">
          <span className="minimal-landing-footer-note">
            SalesGenie AI · Revenue Forecasting Workspace
          </span>
          <nav className="minimal-landing-footer-links" aria-label="Workspace navigation">
            <button
              type="button"
              className="minimal-landing-footer-link"
              onClick={() => onEnterWorkspace("dashboard")}
            >
              Dashboard
            </button>
            <button
              type="button"
              className="minimal-landing-footer-link"
              onClick={() => onEnterWorkspace("directory")}
            >
              Prospect Directory
            </button>
            <button
              type="button"
              className="minimal-landing-footer-link"
              onClick={() => onEnterWorkspace("pipeline")}
            >
              Revenue Ledger
            </button>
            <button
              type="button"
              className="minimal-landing-footer-link"
              onClick={() => onEnterWorkspace("crm")}
            >
              CRM Integration
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}
