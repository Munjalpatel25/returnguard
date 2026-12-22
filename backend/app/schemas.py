from typing import Any, Literal
from pydantic import BaseModel, Field

ClaimStatus = Literal["PENDING", "PROCESSING", "APPROVED", "REJECTED", "NEEDS_REVIEW"]
PipelineStage = Literal[
    "duplicate_check", "sanitizer", "extraction", "policy_rag", "rule_engine", "decision"
]


class LineItem(BaseModel):
    name: str
    qty: int = 1
    price: float


class ExtractedEvidence(BaseModel):
    merchant_name: str
    invoice_number: str
    purchase_date: str
    total_amount: float
    currency: str = "USD"
    items: list[LineItem] = Field(default_factory=list)
    claimed_damage_type: str = "unknown"
    damage_severity: str = "unknown"
    ocr_confidence: float = 0.0


class FraudChecks(BaseModel):
    sha256_duplicate: bool = False
    phash_match: bool = False
    phash_distance: int | None = None
    injection_detected: bool = False
    injection_score: float = 0.0


class RuleResult(BaseModel):
    rule_id: str
    rule_name: str
    passed: bool
    actual_value: str
    expected_value: str
    severity: Literal["CRITICAL", "WARNING", "INFO"] = "CRITICAL"
    message: str


class PolicyCitation(BaseModel):
    chunk_id: str
    section_title: str
    content: str
    rrf_score: float
    bm25_rank: int | None = None
    vector_rank: int | None = None


class ClaimSubmitResponse(BaseModel):
    claim_id: str
    status: ClaimStatus
    stream_url: str


class ClaimDetailResponse(BaseModel):
    claim_id: str
    order_id: str
    scenario_tag: str | None = None
    status: ClaimStatus
    customer_reason: str
    extracted: ExtractedEvidence | None = None
    fraud_checks: FraudChecks = Field(default_factory=FraudChecks)
    rule_results: list[RuleResult] = Field(default_factory=list)
    citations: list[PolicyCitation] = Field(default_factory=list)
    provider_used: str = "mock"
    total_latency_ms: int = 0
    reviewer_note: str | None = None
    created_at: str


class ReviewRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    reviewer_note: str = Field(..., min_length=3, max_length=1000)


class StageEvent(BaseModel):
    stage: PipelineStage
    status: Literal["RUNNING", "DONE", "FAILED"]
    passed: bool = True
    latency_ms: int = 0
    summary: str
    data: dict[str, Any] = Field(default_factory=dict)
