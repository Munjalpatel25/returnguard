from datetime import datetime, timezone
from app.schemas import ClaimStatus, ExtractedEvidence, FraudChecks, RuleResult


def evaluate_claim_rules(
    order: dict | None,
    extracted: ExtractedEvidence,
    fraud: FraudChecks,
) -> tuple[ClaimStatus, list[RuleResult]]:
    """
    100% deterministic rule engine. The LLM never makes the final approve/reject call.
    """
    results: list[RuleResult] = []
    has_reject = False
    has_review = False

    # 1. Duplicate Evidence Check (SHA-256 or perceptual pHash <= 5)
    is_dup = fraud.sha256_duplicate or fraud.phash_match
    results.append(
        RuleResult(
            rule_id="DUPLICATE_EVIDENCE",
            rule_name="Unique Evidence & Perceptual Hash Check",
            passed=not is_dup,
            actual_value=(
                "Exact SHA-256 match"
                if fraud.sha256_duplicate
                else (
                    f"Perceptual pHash match (dist={fraud.phash_distance})"
                    if fraud.phash_match
                    else f"Unique (min dist={fraud.phash_distance if fraud.phash_distance is not None else 'N/A'})"
                )
            ),
            expected_value="No SHA-256 match and pHash distance > 8",
            severity="CRITICAL",
            message=(
                "Duplicate or cropped/reused photo detected from a prior claim."
                if is_dup
                else "Submitted evidence is unique."
            ),
        )
    )
    if is_dup:
        has_reject = True

    # 2. Prompt Injection Defense
    results.append(
        RuleResult(
            rule_id="PROMPT_INJECTION",
            rule_name="Adversarial / Prompt-Injection Gate",
            passed=not fraud.injection_detected,
            actual_value=f"suspicion_score={fraud.injection_score}",
            expected_value="suspicion_score < 0.45",
            severity="WARNING",
            message=(
                "Potential prompt-injection directive detected; escalated for human audit."
                if fraud.injection_detected
                else "No adversarial override patterns detected."
            ),
        )
    )
    if fraud.injection_detected:
        has_review = True

    # 3. OCR Confidence Threshold (< 0.85 triggers HITL)
    ocr_ok = extracted.ocr_confidence >= 0.85
    results.append(
        RuleResult(
            rule_id="OCR_CONFIDENCE_GATE",
            rule_name="Document Extraction Confidence (>= 0.85)",
            passed=ocr_ok,
            actual_value=f"{extracted.ocr_confidence:.2f}",
            expected_value=">= 0.85",
            severity="WARNING",
            message=(
                "Extraction confidence meets automated threshold."
                if ocr_ok
                else "Low OCR confidence (< 0.85); escalated to human specialist."
            ),
        )
    )
    if not ocr_ok:
        has_review = True

    # 4. Order Existence
    order_ok = order is not None
    results.append(
        RuleResult(
            rule_id="ORDER_EXISTS",
            rule_name="Merchant Order Verification",
            passed=order_ok,
            actual_value=order["order_id"] if order else "Not found",
            expected_value="Valid order record in DB",
            severity="CRITICAL",
            message=(
                "Order located in merchant database."
                if order_ok
                else "Order ID does not exist in merchant database."
            ),
        )
    )
    if not order_ok:
        has_reject = True
        return "REJECTED", results

    # 5. Category Returnability
    cat_ok = bool(order.get("returnable", True))
    results.append(
        RuleResult(
            rule_id="CATEGORY_ELIGIBILITY",
            rule_name="Product Category Return Eligibility",
            passed=cat_ok,
            actual_value=f"{order['category']} (returnable={cat_ok})",
            expected_value="Returnable category",
            severity="CRITICAL",
            message=(
                "Product category is eligible for return/warranty."
                if cat_ok
                else "Opened consumables/non-returnable items are ineligible."
            ),
        )
    )
    if not cat_ok:
        has_reject = True

    # 6. Warranty Window Check
    try:
        purchase_dt = datetime.strptime(order["purchase_date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        days_since = (datetime.now(timezone.utc) - purchase_dt).days
    except Exception:
        days_since = 999
    warranty_days = int(order.get("warranty_days", 30))
    window_ok = 0 <= days_since <= warranty_days
    results.append(
        RuleResult(
            rule_id="WARRANTY_WINDOW",
            rule_name=f"{warranty_days}-Day Return & Warranty Window",
            passed=window_ok,
            actual_value=f"{days_since} days since purchase",
            expected_value=f"<= {warranty_days} days",
            severity="CRITICAL",
            message=(
                f"Submitted within {warranty_days}-day warranty window."
                if window_ok
                else f"Claim expired ({days_since} days > {warranty_days}-day limit)."
            ),
        )
    )
    if not window_ok:
        has_reject = True

    # 7. Receipt Total vs Order Total Variance (<= 2%)
    order_total = float(order["order_total"])
    variance = abs(extracted.total_amount - order_total) / max(order_total, 0.01)
    amount_ok = variance <= 0.02
    results.append(
        RuleResult(
            rule_id="AMOUNT_VARIANCE",
            rule_name="Invoice Total Variance (<= 2%)",
            passed=amount_ok,
            actual_value=f"${extracted.total_amount:.2f} (var {variance*100:.1f}%)",
            expected_value=f"${order_total:.2f} (+/- 2%)",
            severity="CRITICAL",
            message=(
                "Invoice total matches order record within 2% tolerance."
                if amount_ok
                else f"Invoice total (${extracted.total_amount:.2f}) mismatches order (${order_total:.2f}) by {variance*100:.1f}%."
            ),
        )
    )
    if not amount_ok:
        has_reject = True

    if has_reject:
        return "REJECTED", results
    if has_review:
        return "NEEDS_REVIEW", results
    return "APPROVED", results
