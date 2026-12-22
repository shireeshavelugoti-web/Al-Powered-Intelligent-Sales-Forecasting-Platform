import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api/client";
import { SAMPLE_SALES_RECORDS } from "../data/sampleSales";
import { dashboardKeys } from "../lib/queryKeys";
import type { SalesRecordCreatePayload } from "../types/sales";
import type { DashboardFilterState } from "./useDashboardFilters";

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function useSalesRecordsQuery(limit = 200) {
  return useQuery({
    queryKey: dashboardKeys.salesRecords(limit),
    queryFn: () => api.listSalesRecords(limit),
  });
}

export function useRevenueForecastQuery(months: number) {
  return useQuery({
    queryKey: dashboardKeys.revenueForecast(months),
    queryFn: async () => {
      try {
        return await api.getRevenueForecast(months);
      } catch (error) {
        // HTTP 400 indicates fewer than 3 distinct months of sales history;
        // surface null so the UI renders its guided onboarding state cleanly.
        if (error instanceof ApiError && error.status === 400) {
          return null;
        }
        throw error;
      }
    },
    throwOnError: (error) =>
      !(error instanceof ApiError && error.status === 400),
  });
}

export function useSalesPerformanceQuery(
  filters: Pick<DashboardFilterState, "window" | "start" | "end">,
  topN = 8
) {
  const params = useMemo(() => {
    if (filters.window === "30d") {
      return {
        startDate: isoDateDaysAgo(30),
        endDate: todayIsoDate(),
        topN,
      };
    }
    if (filters.window === "90d") {
      return {
        startDate: isoDateDaysAgo(90),
        endDate: todayIsoDate(),
        topN,
      };
    }
    if (filters.window === "custom") {
      return {
        startDate: filters.start || undefined,
        endDate: filters.end || undefined,
        topN,
      };
    }
    return { topN };
  }, [filters.window, filters.start, filters.end, topN]);

  const invalidCustomRange =
    Boolean(params.startDate && params.endDate && params.startDate > params.endDate);

  return useQuery({
    queryKey: dashboardKeys.salesPerformance(params),
    queryFn: () =>
      api.getSalesPerformance({
        start_date: params.startDate,
        end_date: params.endDate,
        top_n: params.topN,
      }),
    enabled: !invalidCustomRange,
    throwOnError: true,
  });
}

export function useCreateSaleMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SalesRecordCreatePayload) =>
      api.createSalesRecord(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "sales-records"],
        }),
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "revenue-forecast"],
        }),
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "sales-performance"],
        }),
      ]);
    },
  });
}

export function useSeedSampleSalesMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      for (const sample of SAMPLE_SALES_RECORDS) {
        await api.createSalesRecord(sample);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "sales-records"],
        }),
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "revenue-forecast"],
        }),
        queryClient.invalidateQueries({
          queryKey: [...dashboardKeys.all, "sales-performance"],
        }),
      ]);
    },
  });
}
