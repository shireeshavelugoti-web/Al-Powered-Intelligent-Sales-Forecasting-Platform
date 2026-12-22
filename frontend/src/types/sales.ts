export type LeadStatus =
  | "New"
  | "Contacted"
  | "Qualified"
  | "Proposal"
  | "Won"
  | "Lost";

export const LEAD_STATUSES: readonly LeadStatus[] = [
  "New",
  "Contacted",
  "Qualified",
  "Proposal",
  "Won",
  "Lost",
] as const;

export interface Lead {
  id: number;
  company_name: string;
  industry: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  employee_count: string | null;
  location: string | null;
  description: string | null;
  technology_stack: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface LeadCreatePayload {
  company_name: string;
  industry: string;
  contact_person?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  employee_count?: string | null;
  location?: string | null;
  description?: string | null;
  technology_stack?: string | null;
  status: string;
}

export type LeadUpdatePayload = Partial<LeadCreatePayload>;

export interface CompanyAnalysis {
  id: number;
  lead_id: number;
  company_overview: string;
  business_needs: string;
  opportunities: string;
  industry_analysis: string;
  qualification_score: number;
  recommended_action: string;
  generated_at: string;
}

export interface ScoreRequest {
  company_growth: number;
  industry_match: number;
  technology_alignment: number;
  business_need: number;
  engagement_level: number;
}

export interface LeadScoreRecord {
  id: number;
  lead_id: number;
  company_growth: number;
  industry_match: number;
  technology_alignment: number;
  business_need: number;
  engagement_level: number;
  total_score: number;
  priority: "High" | "Medium" | "Low" | string;
  conversation_probability: number | null;
  probability_source: string | null;
  created_at: string;
}

export interface EmailGenerationRequest {
  tone: string;
  service_offered: string;
  additional_context?: string | null;
}

export interface OutreachEmailRecord {
  id: number;
  lead_id: number;
  recipient: string;
  subject: string;
  body: string;
  tone: string;
  created_at: string;
}

export interface OutreachRecommendationRecord {
  id: number;
  lead_id: number;
  channel: string;
  follow_up_timing: string;
  strategy: string;
  next_action: string;
  created_at: string;
}

export interface LeadIntelligenceBundle {
  analysis: CompanyAnalysis | null;
  score: LeadScoreRecord | null;
  emails: OutreachEmailRecord[];
  recommendation: OutreachRecommendationRecord | null;
}

export interface ConversationRecord {
  id: number;
  lead_id: number;
  meeting_title: string;
  message: string;
  sender: string;
  audio_file_path: string | null;
  transcript: string | null;
  status: string;
  sent_at: string;
}

export interface ConversationUploadResponse {
  message: string;
  conversation_id: number;
  lead_id: number;
  meeting_title: string;
  status: string;
}

export interface ConversationTranscribeResponse {
  message: string;
  conversation_id: number;
  transcript: string;
  status: string;
}

export interface CRMConnectionRecord {
  id: number;
  provider: string;
  encrypted_access_token: string;
  is_connected: boolean;
  connected_at: string;
  last_synced_at: string | null;
}

export interface CRMSyncLogRecord {
  id: number;
  lead_id: number | null;
  company_name: string | null;
  contact_person: string | null;
  email: string | null;
  crm_platform: string;
  sync_status: string;
  message: string | null;
  previous_stage: string | null;
  current_stage: string | null;
  timestamp: string;
}

export interface CRMConnectResponse {
  message: string;
  provider: string;
  connection: boolean;
}

export interface CRMStatusResponse {
  provider: string;
  is_connected: boolean;
  connected_at: string | null;
  last_synced_at: string | null;
}

export type CRMSyncDirection = "pull" | "push" | "bidirectional";

export interface CRMSyncCounts {
  total_contacts: number;
  created: number;
  updated: number;
  skipped?: number;
}

export interface CRMSyncResponse extends CRMSyncCounts {
  message: string;
  direction?: CRMSyncDirection;
  pulled?: CRMSyncCounts;
  pushed?: CRMSyncCounts;
}

export interface SalesRecord {
  id: number;
  sale_date: string;
  amount: number;
  salesperson_name: string | null;
  description: string | null;
  created_at: string;
}

export interface SalesRecordCreatePayload {
  sale_date: string;
  amount: number;
  salesperson_name: string;
  description?: string | null;
}

export interface MonthlyRevenuePoint {
  month: string;
  revenue: number;
}

export interface RevenueForecastResponse {
  historical_data: MonthlyRevenuePoint[];
  forecast_data: MonthlyRevenuePoint[];
  total_predicted_revenue: number;
  forecast_months: number;
  model: string;
}

export interface SalespersonPerformance {
  rank: number;
  salesperson_name: string;
  total_revenue: number;
  total_sales: number;
  average_sale_value: number;
}

export interface SalesPerformanceResponse {
  total_revenue: number;
  total_sales: number;
  total_salespeople: number;
  top_performer: string | null;
  rankings: SalespersonPerformance[];
}

export type WorkspaceView =
  | "dashboard"
  | "pipeline"
  | "directory"
  | "workbench"
  | "conversations"
  | "crm";
export type WorkbenchTab = "intelligence" | "scoring" | "outreach" | "profile";
