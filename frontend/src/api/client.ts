import type {
  CompanyAnalysis,
  ConversationTranscribeResponse,
  ConversationUploadResponse,
  CRMConnectResponse,
  CRMStatusResponse,
  CRMSyncDirection,
  CRMSyncLogRecord,
  CRMSyncResponse,
  EmailGenerationRequest,
  Lead,
  LeadCreatePayload,
  LeadScoreRecord,
  LeadUpdatePayload,
  OutreachEmailRecord,
  OutreachRecommendationRecord,
  RevenueForecastResponse,
  SalesPerformanceResponse,
  SalesRecord,
  SalesRecordCreatePayload,
  ScoreRequest,
} from "../types/sales";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") {
      return data.detail;
    }
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: { loc?: unknown[]; msg?: string }) => {
          const field = Array.isArray(item.loc)
            ? String(item.loc[item.loc.length - 1] ?? "field")
            : "field";
          return `${field}: ${item.msg ?? "invalid value"}`;
        })
        .join("; ");
    }
    return `Request failed with status ${response.status}`;
  } catch {
    return response.statusText || `Request failed with status ${response.status}`;
  }
}

async function requestJson<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

async function requestOptionalJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }
  return (await response.json()) as T;
}

export const api = {
  async checkHealth(): Promise<{ status: string }> {
    return requestJson<{ status: string }>("/health");
  },

  async listLeads(params?: {
    search?: string;
    status?: string;
    limit?: number;
  }): Promise<Lead[]> {
    const query = new URLSearchParams();
    if (params?.search?.trim()) query.set("search", params.search.trim());
    if (params?.status?.trim()) query.set("status", params.status.trim());
    query.set("limit", String(params?.limit ?? 200));
    return requestJson<Lead[]>(`/api/leads/?${query.toString()}`);
  },

  async createLead(payload: LeadCreatePayload): Promise<Lead> {
    return requestJson<Lead>("/api/leads/", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateLead(leadId: number, payload: LeadUpdatePayload): Promise<Lead> {
    return requestJson<Lead>(`/api/leads/${leadId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async deleteLead(leadId: number): Promise<{ message: string }> {
    return requestJson<{ message: string }>(`/api/leads/${leadId}`, {
      method: "DELETE",
    });
  },

  async getLatestAnalysis(leadId: number): Promise<CompanyAnalysis | null> {
    return requestOptionalJson<CompanyAnalysis>(
      `/api/analysis/${leadId}/latest`
    );
  },

  async runAnalysis(leadId: number): Promise<CompanyAnalysis> {
    return requestJson<CompanyAnalysis>(`/api/analysis/${leadId}`, {
      method: "POST",
    });
  },

  async getLatestScore(leadId: number): Promise<LeadScoreRecord | null> {
    return requestOptionalJson<LeadScoreRecord>(`/api/scoring/${leadId}`);
  },

  async predictScore(
    leadId: number,
    payload: ScoreRequest
  ): Promise<LeadScoreRecord> {
    return requestJson<LeadScoreRecord>(`/api/scoring/predict/${leadId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async listEmails(leadId: number): Promise<OutreachEmailRecord[]> {
    return requestJson<OutreachEmailRecord[]>(`/api/outreach/${leadId}`);
  },

  async generateEmail(
    leadId: number,
    payload: EmailGenerationRequest
  ): Promise<OutreachEmailRecord> {
    return requestJson<OutreachEmailRecord>(
      `/api/outreach/generate/${leadId}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async generateRecommendation(
    leadId: number
  ): Promise<OutreachRecommendationRecord> {
    return requestJson<OutreachRecommendationRecord>(
      `/api/outreach/recommend/${leadId}`,
      {
        method: "POST",
      }
    );
  },

  /* ── Conversation Upload & Transcription ── */

  async uploadConversation(
    leadId: number,
    meetingTitle: string,
    audio: File
  ): Promise<ConversationUploadResponse> {
    const form = new FormData();
    form.append("lead_id", String(leadId));
    form.append("meeting_title", meetingTitle);
    form.append("audio", audio);

    const response = await fetch("/api/conversations/upload", {
      method: "POST",
      body: form,
    });

    if (!response.ok) {
      const detail = await parseErrorDetail(response);
      throw new ApiError(response.status, detail);
    }

    return (await response.json()) as ConversationUploadResponse;
  },

  async transcribeConversation(
    conversationId: number
  ): Promise<ConversationTranscribeResponse> {
    return requestJson<ConversationTranscribeResponse>(
      `/api/conversations/${conversationId}/transcribe`,
      { method: "POST" }
    );
  },

  /* ── CRM Integration (HubSpot) ── */

  async connectCRM(provider: string): Promise<CRMConnectResponse> {
    const query = new URLSearchParams();
    query.set("provider", provider);

    return requestJson<CRMConnectResponse>(
      `/api/crm/connect?${query.toString()}`,
      { method: "POST" }
    );
  },

  async disconnectCRM(provider: string): Promise<CRMConnectResponse> {
    const query = new URLSearchParams();
    query.set("provider", provider);

    return requestJson<CRMConnectResponse>(
      `/api/crm/disconnect?${query.toString()}`,
      { method: "POST" }
    );
  },

  async getCRMStatus(provider: string): Promise<CRMStatusResponse | null> {
    const query = new URLSearchParams();
    query.set("provider", provider);
    return requestOptionalJson<CRMStatusResponse>(
      `/api/crm/status?${query.toString()}`
    );
  },

  async getCRMLogs(
    provider: string,
    limit = 50
  ): Promise<CRMSyncLogRecord[]> {
    const query = new URLSearchParams();
    query.set("provider", provider);
    query.set("limit", String(limit));
    return requestJson<CRMSyncLogRecord[]>(
      `/api/crm/logs?${query.toString()}`
    );
  },

  async syncCRM(
    provider: string,
    direction: CRMSyncDirection = "pull",
    leadIds?: number[]
  ): Promise<CRMSyncResponse> {
    const query = new URLSearchParams();
    query.set("provider", provider);
    query.set("direction", direction);
    return requestJson<CRMSyncResponse>(
      `/api/crm/sync?${query.toString()}`,
      {
        method: "POST",
        ...(leadIds ? { body: JSON.stringify({ lead_ids: leadIds }) } : {}),
      }
    );
  },

  /* ── Revenue Forecasting & Sales Performance ── */

  async listSalesRecords(limit = 200): Promise<SalesRecord[]> {
    const query = new URLSearchParams();
    query.set("limit", String(limit));
    return requestJson<SalesRecord[]>(
      `/api/revenue/records?${query.toString()}`
    );
  },

  async createSalesRecord(
    payload: SalesRecordCreatePayload
  ): Promise<SalesRecord> {
    return requestJson<SalesRecord>("/api/revenue/records", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getRevenueForecast(months = 3): Promise<RevenueForecastResponse> {
    const query = new URLSearchParams();
    query.set("months", String(months));
    return requestJson<RevenueForecastResponse>(
      `/api/revenue/forecast?${query.toString()}`
    );
  },

  async getSalesPerformance(params?: {
    start_date?: string;
    end_date?: string;
    top_n?: number;
  }): Promise<SalesPerformanceResponse> {
    const query = new URLSearchParams();
    if (params?.start_date) query.set("start_date", params.start_date);
    if (params?.end_date) query.set("end_date", params.end_date);
    if (params?.top_n) query.set("top_n", String(params.top_n));
    const qs = query.toString();
    return requestJson<SalesPerformanceResponse>(
      qs ? `/api/performance/sales?${qs}` : "/api/performance/sales"
    );
  },
};
