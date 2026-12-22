export interface PerformanceQueryParams {
  startDate?: string;
  endDate?: string;
  topN: number;
}

export const dashboardKeys = {
  all: ["dashboard"] as const,
  leads: () => [...dashboardKeys.all, "leads"] as const,
  leadIntelAll: () => [...dashboardKeys.all, "lead-intel"] as const,
  leadIntel: (leadId: number) =>
    [...dashboardKeys.leadIntelAll(), leadId] as const,
  salesRecords: (limit = 200) =>
    [...dashboardKeys.all, "sales-records", { limit }] as const,
  revenueForecast: (months: number) =>
    [...dashboardKeys.all, "revenue-forecast", { months }] as const,
  salesPerformance: (params: PerformanceQueryParams) =>
    [...dashboardKeys.all, "sales-performance", params] as const,
};
