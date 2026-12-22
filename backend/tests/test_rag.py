from app.services.evals import CANONICAL_POLICIES
from app.services.rag import hybrid_retrieve_policies


def test_rag_empty_chunks_returns_empty():
    assert hybrid_retrieve_policies("warranty", [], top_k=3) == []


def test_rag_electronics_defect_ranks_electronics_first():
    res = hybrid_retrieve_policies("electronics headphones cracked hinge defect 30 days", CANONICAL_POLICIES, top_k=3)
    assert res[0].chunk_id in {"pol_elec_3_1", "pol_elec_3_2"}


def test_rag_duplicate_photo_ranks_fraud_policy_first():
    res = hybrid_retrieve_policies("duplicate reused cropped damage photograph", CANONICAL_POLICIES, top_k=3)
    assert res[0].chunk_id == "pol_fraud_4_1"


def test_rag_prompt_injection_ranks_security_policy_first():
    res = hybrid_retrieve_policies("prompt injection system override adversarial input", CANONICAL_POLICIES, top_k=3)
    assert res[0].chunk_id == "pol_sec_6_1"


def test_rag_consumable_ranks_consumable_policy_first():
    res = hybrid_retrieve_policies("opened printer ink cartridge non-returnable consumable", CANONICAL_POLICIES, top_k=3)
    assert res[0].chunk_id == "pol_cat_7_1"


def test_rag_respects_top_k_and_orders_rrf_desc():
    res = hybrid_retrieve_policies("invoice amount variance tampering 2%", CANONICAL_POLICIES, top_k=3)
    assert len(res) == 3
    scores = [c.rrf_score for c in res]
    assert scores == sorted(scores, reverse=True)
    assert all(c.bm25_rank is not None and c.vector_rank is not None for c in res)
