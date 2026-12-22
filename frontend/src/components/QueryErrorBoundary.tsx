import type { ReactNode } from "react";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { ErrorBoundary } from "react-error-boundary";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface QueryErrorBoundaryProps {
  title: string;
  children: ReactNode;
}

export function QueryErrorBoundary({
  title,
  children,
}: QueryErrorBoundaryProps) {
  const { reset } = useQueryErrorResetBoundary();

  return (
    <ErrorBoundary
      onReset={reset}
      fallbackRender={({ error, resetErrorBoundary }) => {
        const message =
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while loading this panel.";
        return (
          <section className="panel" role="alert" aria-label={`${title} error`}>
            <div className="panel-body">
              <div className="alert-banner alert-error" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <AlertTriangle size={16} aria-hidden="true" />
                  <div>
                    <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                      {title} unavailable
                    </strong>
                    <span style={{ fontSize: "var(--text-xs)" }}>{message}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={resetErrorBoundary}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Retry
                </button>
              </div>
            </div>
          </section>
        );
      }}
    >
      {children}
    </ErrorBoundary>
  );
}
