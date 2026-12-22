// Mirrors E:\returnguard\docs\API_CONTRACT.md and backend/app/schemas.py.
// Keep in sync with the contract; do not add fields the backend does not send.

export type ClaimStatus =
  | "PENDING"
  | "PROCESSING"
  | "APPROVED"
  | "REJECTED"
  | "NEEDS_REVIEW";

export type FinalDecision = "APPROVED" | "REJECTED";

export type PipelineStage =
  | "duplicate_check"
  | "sanitizer"
  | "extraction"
  | "policy_rag"
  | "rule_engine"
  | "decision";

export interface LineItem {
  name: string;
  qty: number;
  price: number;
}

export interface ExtractedEvidence {
  merchant_name: string;
  invoice_number: string;
  purchase_date: string;
  total_amount: number;
  currency: string;
  items: LineItem[];
  claimed_damage_type: string;
  damage_severity: string;
  ocr_confidence: number;
}

export interface FraudChecks {
  sha256_duplicate: boolean;
  phash_match: boolean;
  phash_distance: number | null;
  injection_detected: boolean;
  injection_score: number;
}

export type RuleSeverity = "CRITICAL" | "WARNING" | "INFO";

export interface RuleResult {
  rule_id: string;
  rule_name: string;
  passed: boolean;
  actual_value: string;
  expected_value: string;
  severity: RuleSeverity;
  message: string;
}

export interface PolicyCitation {
  chunk_id: string;
  section_title: string;
  content: string;
  rrf_score: number;
  bm25_rank: number | null;
  vector_rank: number | null;
}

export interface ClaimDetail {
  claim_id: string;
  order_id: string;
  scenario_tag: string | null;
  status: ClaimStatus;
  customer_reason: string;
  extracted: ExtractedEvidence | null;
  fraud_checks: FraudChecks;
  rule_results: RuleResult[];
  citations: PolicyCitation[];
  provider_used: string;
  total_latency_ms: number;
  reviewer_note: string | null;
  created_at: string;
}

export interface ClaimSubmitResponse {
  claim_id: string;
  status: ClaimStatus;
  stream_url: string;
}

export interface ClaimList {
  items: ClaimDetail[];
  total: number;
}

export interface StageEvent {
  stage: PipelineStage;
  status: "RUNNING" | "DONE" | "FAILED";
  passed: boolean;
  latency_ms: number;
  summary: string;
  data: Record<string, unknown>;
}

export type BreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface ProviderHealth {
  state: BreakerState;
  failures?: number;
  configured?: boolean;
}

export interface Health {
  status: string;
  llm_mode: "mock" | "live" | string;
  providers: Record<string, ProviderHealth>;
  database: string;
}

export interface Preset {
  preset_id: string;
  label: string;
  badge: string;
  order_id: string;
  customer_reason: string;
}

export interface BaselineMetrics {
  macro_f1: number;
  accuracy: number;
  fraud_catch_rate: number;
  false_approval_rate: number;
  p95_latency_ms: number;
}

export interface SystemMetrics extends BaselineMetrics {
  citation_recall_at_3: number;
}

export interface CategoryScore {
  category: string;
  baseline_f1: number;
  system_f1: number;
}

export interface EvalReport {
  dataset_size: number;
  last_run_at: string;
  baseline: BaselineMetrics;
  full_system: SystemMetrics;
  by_category: CategoryScore[];
}
