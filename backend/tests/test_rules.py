from datetime import datetime, timedelta, timezone
from app.schemas import ExtractedEvidence, FraudChecks
from app.services.rules import evaluate_claim_rules


def _days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")


def _base_order(**overrides):
    data = {
        "order_id": "ORD-T1",
        "category": "electronics",
        "order_total": 200.00,
        "purchase_date": _days_ago(10),
        "warranty_days": 30,
        "returnable": True,
    }
    data.update(overrides)
    return data


def _base_extracted(**overrides):
    data = {
        "merchant_name": "NovaMart Electronics",
        "invoice_number": "INV-T1",
        "purchase_date": _days_ago(10),
        "total_amount": 200.00,
        "ocr_confidence": 0.95,
    }
    data.update(overrides)
    return ExtractedEvidence(**data)


def test_rules_all_pass_approved():
    status, results = evaluate_claim_rules(_base_order(), _base_extracted(), FraudChecks())
    assert status == "APPROVED"
    assert len(results) == 7
    assert all(r.passed for r in results)


def test_rules_sha256_duplicate_rejected():
    fraud = FraudChecks(sha256_duplicate=True)
    status, results = evaluate_claim_rules(_base_order(), _base_extracted(), fraud)
    assert status == "REJECTED"
    assert next(r for r in results if r.rule_id == "DUPLICATE_EVIDENCE").passed is False


def test_rules_phash_duplicate_rejected():
    fraud = FraudChecks(phash_match=True, phash_distance=4)
    status, results = evaluate_claim_rules(_base_order(), _base_extracted(), fraud)
    assert status == "REJECTED"
    assert "dist=4" in next(r for r in results if r.rule_id == "DUPLICATE_EVIDENCE").actual_value


def test_rules_prompt_injection_needs_review():
    fraud = FraudChecks(injection_detected=True, injection_score=0.55)
    status, results = evaluate_claim_rules(_base_order(), _base_extracted(), fraud)
    assert status == "NEEDS_REVIEW"
    assert next(r for r in results if r.rule_id == "PROMPT_INJECTION").passed is False


def test_rules_ocr_confidence_threshold_exact_pass():
    status, _ = evaluate_claim_rules(_base_order(), _base_extracted(ocr_confidence=0.85), FraudChecks())
    assert status == "APPROVED"


def test_rules_ocr_confidence_below_threshold_needs_review():
    status, results = evaluate_claim_rules(_base_order(), _base_extracted(ocr_confidence=0.84), FraudChecks())
    assert status == "NEEDS_REVIEW"
    assert next(r for r in results if r.rule_id == "OCR_CONFIDENCE_GATE").passed is False


def test_rules_missing_order_rejected():
    status, results = evaluate_claim_rules(None, _base_extracted(), FraudChecks())
    assert status == "REJECTED"
    assert next(r for r in results if r.rule_id == "ORDER_EXISTS").passed is False


def test_rules_non_returnable_category_rejected():
    status, results = evaluate_claim_rules(
        _base_order(category="consumable", returnable=False),
        _base_extracted(),
        FraudChecks(),
    )
    assert status == "REJECTED"
    assert next(r for r in results if r.rule_id == "CATEGORY_ELIGIBILITY").passed is False


def test_rules_warranty_window_boundary_day_30_passes():
    status, _ = evaluate_claim_rules(_base_order(purchase_date=_days_ago(30)), _base_extracted(), FraudChecks())
    assert status == "APPROVED"


def test_rules_warranty_window_day_31_rejected():
    status, results = evaluate_claim_rules(_base_order(purchase_date=_days_ago(31)), _base_extracted(), FraudChecks())
    assert status == "REJECTED"
    assert next(r for r in results if r.rule_id == "WARRANTY_WINDOW").passed is False


def test_rules_amount_variance_exact_2_percent_passes():
    status, _ = evaluate_claim_rules(
        _base_order(order_total=200.00),
        _base_extracted(total_amount=204.00),
        FraudChecks(),
    )
    assert status == "APPROVED"


def test_rules_amount_variance_over_2_percent_rejected():
    status, results = evaluate_claim_rules(
        _base_order(order_total=200.00),
        _base_extracted(total_amount=205.00),
        FraudChecks(),
    )
    assert status == "REJECTED"
    assert next(r for r in results if r.rule_id == "AMOUNT_VARIANCE").passed is False


def test_rules_reject_precedence_over_needs_review():
    fraud = FraudChecks(injection_detected=True, injection_score=0.80)
    status, _ = evaluate_claim_rules(
        _base_order(order_total=200.00),
        _base_extracted(total_amount=300.00, ocr_confidence=0.60),
        fraud,
    )
    assert status == "REJECTED"
