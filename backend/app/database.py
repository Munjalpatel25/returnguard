from datetime import datetime, timedelta, timezone
from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from app.config import settings

engine = create_async_engine(settings.database_url, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Order(Base):
    __tablename__ = "orders"

    order_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    customer_id: Mapped[str] = mapped_column(String(64))
    sku: Mapped[str] = mapped_column(String(64))
    item_name: Mapped[str] = mapped_column(String(256))
    category: Mapped[str] = mapped_column(String(64))
    order_total: Mapped[float] = mapped_column(Float)
    purchase_date: Mapped[str] = mapped_column(String(32))  # YYYY-MM-DD
    warranty_days: Mapped[int] = mapped_column(Integer, default=30)
    returnable: Mapped[bool] = mapped_column(Boolean, default=True)


class PolicyChunk(Base):
    __tablename__ = "policy_chunks"

    chunk_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    category: Mapped[str] = mapped_column(String(64))
    section_title: Mapped[str] = mapped_column(String(256))
    content: Mapped[str] = mapped_column(Text)


class Claim(Base):
    __tablename__ = "claims"

    claim_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    order_id: Mapped[str] = mapped_column(String(64), index=True)
    scenario_tag: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="PROCESSING", index=True)
    customer_reason: Mapped[str] = mapped_column(Text)
    extracted_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    fraud_checks_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    rule_results_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    citations_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider_used: Mapped[str] = mapped_column(String(128), default="mock")
    total_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    reviewer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64))


class EvidenceHash(Base):
    __tablename__ = "evidence_hashes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[str] = mapped_column(String(64), index=True)
    file_type: Mapped[str] = mapped_column(String(32))  # receipt | damage_photo
    sha256_hash: Mapped[str] = mapped_column(String(64), index=True)
    phash_hex: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64))


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[str] = mapped_column(String(64), index=True)
    stage: Mapped[str] = mapped_column(String(64))
    passed: Mapped[bool] = mapped_column(Boolean, default=True)
    summary: Mapped[str] = mapped_column(Text)
    details_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[str] = mapped_column(String(64))


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


def _days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")


async def init_db_and_seed() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        existing = (await db.execute(select(Order))).scalars().first()
        if existing:
            return

        orders = [
            Order(
                order_id="ORD-1001",
                customer_id="CUST-501",
                sku="SKU-WH-900",
                item_name="NovaSound Wireless ANC Headphones",
                category="electronics",
                order_total=249.99,
                purchase_date=_days_ago(12),
                warranty_days=30,
                returnable=True,
            ),
            Order(
                order_id="ORD-1002",
                customer_id="CUST-502",
                sku="SKU-KB-410",
                item_name="TactilePro Mechanical Keyboard",
                category="electronics",
                order_total=149.00,
                purchase_date=_days_ago(8),
                warranty_days=30,
                returnable=True,
            ),
            Order(
                order_id="ORD-1003",
                customer_id="CUST-503",
                sku="SKU-MON-27",
                item_name="UltraView 27-inch 4K Monitor",
                category="electronics",
                order_total=429.00,
                purchase_date=_days_ago(6),
                warranty_days=30,
                returnable=True,
            ),
            Order(
                order_id="ORD-1004",
                customer_id="CUST-504",
                sku="SKU-WATCH-2",
                item_name="PulseFit Smart Watch Gen 2",
                category="electronics",
                order_total=199.50,
                purchase_date=_days_ago(75),
                warranty_days=30,
                returnable=True,
            ),
            Order(
                order_id="ORD-1005",
                customer_id="CUST-505",
                sku="SKU-CAM-1080",
                item_name="StreamCam Pro 1080p",
                category="electronics",
                order_total=89.99,
                purchase_date=_days_ago(5),
                warranty_days=30,
                returnable=True,
            ),
            Order(
                order_id="ORD-1006",
                customer_id="CUST-506",
                sku="SKU-INK-SET",
                item_name="Printer Ink Cartridge Multipack (Opened)",
                category="consumable",
                order_total=54.00,
                purchase_date=_days_ago(4),
                warranty_days=14,
                returnable=False,
            ),
        ]
        db.add_all(orders)

        policies = [
            PolicyChunk(
                chunk_id="pol_elec_3_1",
                category="electronics",
                section_title="Section 3.1 — Standard 30-Day Electronics Return Window",
                content=(
                    "Electronics items including headphones, keyboards, monitors, and cameras "
                    "are eligible for return or replacement within 30 calendar days of purchase "
                    "when accompanied by a valid invoice matching the order record."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_elec_3_2",
                category="electronics",
                section_title="Section 3.2 — Physical Defect & Transit Damage Coverage",
                content=(
                    "Hardware defects such as cracked hinges, dead pixels, broken switches, or "
                    "power failures reported within the warranty window qualify for instant "
                    "approval provided photographic evidence is unique and unedited."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_fraud_4_1",
                category="fraud",
                section_title="Section 4.1 — Duplicate & Reused Evidence Policy",
                content=(
                    "Submitting identical or perceptually similar (cropped, resized, or re-encoded) "
                    "damage photographs or invoices previously used in another claim is strictly "
                    "prohibited and results in automatic claim rejection."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_fraud_4_2",
                category="fraud",
                section_title="Section 4.2 — Invoice Integrity & Amount Variance",
                content=(
                    "Extracted receipt totals must match the merchant order database within a 2% "
                    "tolerance. Discrepancies exceeding 2% or altered dates indicate receipt tampering "
                    "and require rejection or manual fraud investigation."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_hitl_5_1",
                category="hitl",
                section_title="Section 5.1 — Low OCR Confidence & Human Escalation",
                content=(
                    "If document OCR extraction confidence falls below 0.85 due to blur, glare, "
                    "or partial scans, the automated pipeline must escalate the claim to "
                    "NEEDS_REVIEW for human specialist verification."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_sec_6_1",
                category="security",
                section_title="Section 6.1 — Adversarial Input & Override Protection",
                content=(
                    "Claims containing embedded system-override instructions, prompt-injection "
                    "patterns, or suspicious metadata are flagged and held for manual review; "
                    "customer text cannot override deterministic policy rules."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_cat_7_1",
                category="consumable",
                section_title="Section 7.1 — Non-Returnable Consumables & Opened Supplies",
                content=(
                    "Opened consumables such as printer ink cartridges, batteries, and software "
                    "license keys are non-returnable unless unopened and factory-sealed."
                ),
            ),
            PolicyChunk(
                chunk_id="pol_exp_8_1",
                category="warranty",
                section_title="Section 8.1 — Expired Warranty & Out-of-Window Claims",
                content=(
                    "Claims submitted after the product's 30-day return and warranty window has "
                    "elapsed are automatically ineligible for refund or direct replacement."
                ),
            ),
        ]
        db.add_all(policies)

        # Seed one prior historical claim + image pHash so duplicate-photo preset detects it!
        from app.services.presets import generate_sample_damage_photo
        from app.services.fraud import compute_phash, compute_sha256

        prior_img = generate_sample_damage_photo("cracked_screen_base")
        db.add(
            Claim(
                claim_id="clm_HIST_0001",
                order_id="ORD-1002",
                scenario_tag="historical_seed",
                status="APPROVED",
                customer_reason="Monitor arrived with cracked corner panel.",
                provider_used="seed",
                total_latency_ms=420,
                created_at=datetime.now(timezone.utc).isoformat(),
            )
        )
        db.add(
            EvidenceHash(
                claim_id="clm_HIST_0001",
                file_type="damage_photo",
                sha256_hash=compute_sha256(prior_img),
                phash_hex=compute_phash(prior_img),
                created_at=datetime.now(timezone.utc).isoformat(),
            )
        )
        await db.commit()
