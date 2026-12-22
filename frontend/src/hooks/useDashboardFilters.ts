import { useCallback, useEffect, useState } from "react";
import { LEAD_STATUSES } from "../types/sales";

export type ForecastHorizon = 3 | 6 | 12;
export type DateWindowPreset = "all" | "30d" | "90d" | "custom";
export type DashboardSortKey =
  | "company"
  | "stage"
  | "analysis"
  | "score"
  | "probability";
export type SortDirection = "asc" | "desc";
export type DashboardPageSize = 5 | 10 | 20;

export interface DashboardFilterState {
  horizon: ForecastHorizon;
  window: DateWindowPreset;
  start: string;
  end: string;
  stage: string;
  q: string;
  sort: DashboardSortKey;
  dir: SortDirection;
  page: number;
  pageSize: DashboardPageSize;
}

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilterState = {
  horizon: 3,
  window: "all",
  start: "",
  end: "",
  stage: "All",
  q: "",
  sort: "probability",
  dir: "desc",
  page: 1,
  pageSize: 5,
};

const VALID_HORIZONS = new Set<number>([3, 6, 12]);
const VALID_WINDOWS = new Set<string>(["all", "30d", "90d", "custom"]);
const VALID_SORTS = new Set<string>([
  "company",
  "stage",
  "analysis",
  "score",
  "probability",
]);
const VALID_PAGE_SIZES = new Set<number>([5, 10, 20]);
const VALID_STAGES = new Set<string>(["All", ...LEAD_STATUSES]);

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function readFiltersFromUrl(): DashboardFilterState {
  const params = new URLSearchParams(window.location.search);

  const rawHorizon = Number(params.get("horizon"));
  const horizon: ForecastHorizon = VALID_HORIZONS.has(rawHorizon)
    ? (rawHorizon as ForecastHorizon)
    : DEFAULT_DASHBOARD_FILTERS.horizon;

  const rawWindow = params.get("window") ?? "";
  const windowPreset: DateWindowPreset = VALID_WINDOWS.has(rawWindow)
    ? (rawWindow as DateWindowPreset)
    : DEFAULT_DASHBOARD_FILTERS.window;

  const rawStart = params.get("start") ?? "";
  const rawEnd = params.get("end") ?? "";
  const start = isIsoDate(rawStart) ? rawStart : "";
  const end = isIsoDate(rawEnd) ? rawEnd : "";

  const rawStage = params.get("stage") ?? "";
  const stage = VALID_STAGES.has(rawStage)
    ? rawStage
    : DEFAULT_DASHBOARD_FILTERS.stage;

  const q = params.get("q") ?? "";

  const rawSort = params.get("sort") ?? "";
  const sort: DashboardSortKey = VALID_SORTS.has(rawSort)
    ? (rawSort as DashboardSortKey)
    : DEFAULT_DASHBOARD_FILTERS.sort;

  const rawDir = params.get("dir");
  const dir: SortDirection =
    rawDir === "asc" || rawDir === "desc"
      ? rawDir
      : DEFAULT_DASHBOARD_FILTERS.dir;

  const rawPage = Number(params.get("page"));
  const page =
    Number.isInteger(rawPage) && rawPage >= 1
      ? rawPage
      : DEFAULT_DASHBOARD_FILTERS.page;

  const rawPageSize = Number(params.get("pageSize"));
  const pageSize: DashboardPageSize = VALID_PAGE_SIZES.has(rawPageSize)
    ? (rawPageSize as DashboardPageSize)
    : DEFAULT_DASHBOARD_FILTERS.pageSize;

  return {
    horizon,
    window: windowPreset,
    start,
    end,
    stage,
    q,
    sort,
    dir,
    page,
    pageSize,
  };
}

function writeFiltersToUrl(next: DashboardFilterState): void {
  const params = new URLSearchParams(window.location.search);

  const setOrDelete = (key: string, val: string, defaultVal: string) => {
    if (!val || val === defaultVal) {
      params.delete(key);
    } else {
      params.set(key, val);
    }
  };

  setOrDelete("horizon", String(next.horizon), String(DEFAULT_DASHBOARD_FILTERS.horizon));
  setOrDelete("window", next.window, DEFAULT_DASHBOARD_FILTERS.window);
  setOrDelete("start", next.window === "custom" ? next.start : "", "");
  setOrDelete("end", next.window === "custom" ? next.end : "", "");
  setOrDelete("stage", next.stage, DEFAULT_DASHBOARD_FILTERS.stage);
  setOrDelete("q", next.q.trim(), "");
  setOrDelete("sort", next.sort, DEFAULT_DASHBOARD_FILTERS.sort);
  setOrDelete("dir", next.dir, DEFAULT_DASHBOARD_FILTERS.dir);
  setOrDelete("page", String(next.page), String(DEFAULT_DASHBOARD_FILTERS.page));
  setOrDelete("pageSize", String(next.pageSize), String(DEFAULT_DASHBOARD_FILTERS.pageSize));

  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", nextUrl);
}

export function useDashboardFilters() {
  const [filters, setFilters] = useState<DashboardFilterState>(() =>
    readFiltersFromUrl()
  );

  useEffect(() => {
    const onPopState = () => {
      setFilters(readFiltersFromUrl());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const updateFilters = useCallback(
    (updater: (prev: DashboardFilterState) => DashboardFilterState) => {
      setFilters((prev) => {
        const next = updater(prev);
        writeFiltersToUrl(next);
        return next;
      });
    },
    []
  );

  const setHorizon = useCallback(
    (horizon: ForecastHorizon) =>
      updateFilters((prev) => ({ ...prev, horizon })),
    [updateFilters]
  );

  const setDateWindow = useCallback(
    (windowPreset: DateWindowPreset) =>
      updateFilters((prev) => ({ ...prev, window: windowPreset })),
    [updateFilters]
  );

  const setCustomDates = useCallback(
    (start: string, end: string) =>
      updateFilters((prev) => ({ ...prev, window: "custom", start, end })),
    [updateFilters]
  );

  const setStage = useCallback(
    (stage: string) =>
      updateFilters((prev) => ({ ...prev, stage, page: 1 })),
    [updateFilters]
  );

  const setSearchQuery = useCallback(
    (q: string) =>
      updateFilters((prev) => ({ ...prev, q, page: 1 })),
    [updateFilters]
  );

  const setSorting = useCallback(
    (sort: DashboardSortKey) =>
      updateFilters((prev) => {
        if (prev.sort === sort) {
          return {
            ...prev,
            dir: prev.dir === "asc" ? "desc" : "asc",
            page: 1,
          };
        }
        return {
          ...prev,
          sort,
          dir: sort === "company" || sort === "stage" ? "asc" : "desc",
          page: 1,
        };
      }),
    [updateFilters]
  );

  const setPage = useCallback(
    (page: number) =>
      updateFilters((prev) => ({ ...prev, page: Math.max(1, page) })),
    [updateFilters]
  );

  const setPageSize = useCallback(
    (pageSize: DashboardPageSize) =>
      updateFilters((prev) => ({ ...prev, pageSize, page: 1 })),
    [updateFilters]
  );

  const resetFilters = useCallback(() => {
    setFilters(() => {
      writeFiltersToUrl(DEFAULT_DASHBOARD_FILTERS);
      return DEFAULT_DASHBOARD_FILTERS;
    });
  }, []);

  const hasActiveFilters =
    filters.horizon !== DEFAULT_DASHBOARD_FILTERS.horizon ||
    filters.window !== DEFAULT_DASHBOARD_FILTERS.window ||
    filters.stage !== DEFAULT_DASHBOARD_FILTERS.stage ||
    filters.q.trim() !== "" ||
    filters.page !== 1 ||
    filters.pageSize !== DEFAULT_DASHBOARD_FILTERS.pageSize;

  return {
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
  };
}
