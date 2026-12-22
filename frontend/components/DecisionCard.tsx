"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Cpu, Fingerprint, Gavel, Library, Receipt, ShieldQuestion, UserCheck, X } from "lucide-react";
import { useState } from "react";
import { ReviewForm } from "@/components/workspace/ReviewForm";
import { Badge, Card, Mono } from "@/components/ui";
import { fmtDateTime, fmtMoney, fmtMs, fmtPct, titleCase } from "@/lib/format";
import { STATUS_META, TONES } from "@/lib/theme";
import type { ClaimDetail, PolicyCitation, RuleResult } from "@/lib/types";

export function DecisionCard({
  detail,
  onUpdated,
  showHeaderMeta = true,
}: {
  detail: ClaimDetail;
  onUpdated?: (next: ClaimDetail) => void;
  showHeaderMeta?: boolean;
}) {
  const meta = STATUS_META[detail.status];
  const tone = TONES[meta.tone];
  const StatusIcon = meta.icon;
  const passed = detail.rule_results.filter((r) => r.passed).length;
  const total = detail.rule_results.length;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="space-y-4">
      {/* Verdict banner */}
      <Card tone={meta.tone} className="overflow-hidden">
        <div className={clsx("flex items-center gap-4 p-5", tone.bg)}>
          <motion.span
            initial={{ scale: 0.5, rotate: -12 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 14 }}
            className={clsx("grid size-14 shrink-0 place-items-center rounded-2xl", tone.solid)}
          >
            <StatusIcon className="size-7" aria-hidden />
          </motion.span>
          <div className="min-w-0">
            <p className={clsx("text-xs font-semibold uppercase tracking-[0.14em]", tone.text)}>{meta.label}</p>
            <h2 className="text-xl font-semibold tracking-tight text-ink">{meta.headline}</h2>
            {total > 0 && (
              <p className="mt-0.5 text-sm text-ink-dim">
                {passed} of {total} deterministic rules passed
              </p>
            )}
          </div>
        </div>
        {showHeaderMeta && (
          <dl className="grid grid-cols-2 divide-x divide-line border-t border-line text-xs sm:grid-cols-4">
            <MetaCell label="Claim" value={<Mono title={detail.claim_id}>{shortId(detail.claim_id)}</Mono>} />
            <MetaCell label="Order" value={<Mono>{detail.order_id}</Mono>} />
            <MetaCell label="Latency" value={<Mono>{fmtMs(detail.total_latency_ms)}</Mono>} />
            <MetaCell
              label="Provider"
              value={
                <Mono title={detail.provider_used} className="max-w-full">
                  <Cpu className="mr-1 size-3 shrink-0" aria-hidden />
                  <span className="truncate">{detail.provider_used}</span>
                </Mono>
              }
            />
          </dl>
        )}
      </Card>

      {/* Human review override */}
      {detail.status === "NEEDS_REVIEW" && <ReviewForm claimId={detail.claim_id} onReviewed={(d) => onUpdated?.(d)} />}
      {detail.reviewer_note && (
        <Card className="p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/15 text-brand">
              <UserCheck className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-dim">Human reviewer note</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{detail.reviewer_note}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Customer statement */}
      <Section icon={ShieldQuestion} title="Customer statement">
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-dim">{detail.customer_reason}</p>
        <p className="mt-2 text-xs text-ink-faint">Submitted {fmtDateTime(detail.created_at)}</p>
      </Section>

      {/* Fraud signals */}
      <Section icon={Fingerprint} title="Fraud & integrity signals">
        <div className="grid grid-cols-3 gap-2">
          <Signal
            label="SHA-256"
            bad={detail.fraud_checks.sha256_duplicate}
            value={detail.fraud_checks.sha256_duplicate ? "Duplicate" : "Unique"}
          />
          <Signal
            label="pHash distance"
            bad={detail.fraud_checks.phash_match}
            value={detail.fraud_checks.phash_distance === null ? "N/A" : String(detail.fraud_checks.phash_distance)}
          />
          <Signal
            label="Injection score"
            bad={detail.fraud_checks.injection_detected}
            value={detail.fraud_checks.injection_score.toFixed(2)}
          />
        </div>
      </Section>

      {/* Rules */}
      <Section
        icon={Gavel}
        title="Rule-by-rule breakdown"
        right={
          total > 0 && (
            <span className="flex items-center gap-1" aria-label={`${passed} of ${total} rules passed`}>
              {detail.rule_results.map((r) => (
                <span
                  key={r.rule_id}
                  title={r.rule_name}
                  className={clsx("h-1.5 w-4 rounded-full", r.passed ? "bg-ok" : r.severity === "CRITICAL" ? "bg-bad" : "bg-warn")}
                />
              ))}
            </span>
          )
        }
      >
        {total === 0 ? (
          <p className="text-sm text-ink-faint">No rule evaluation was recorded for this claim.</p>
        ) : (
          <ul className="space-y-2">
            {detail.rule_results.map((rule, i) => (
              <RuleRow key={rule.rule_id} rule={rule} index={i} />
            ))}
          </ul>
        )}
      </Section>

      {/* Extracted evidence */}
      {detail.extracted && (
        <Section icon={Receipt} title="Extracted evidence">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Field label="Merchant" value={detail.extracted.merchant_name} />
            <Field label="Invoice" value={detail.extracted.invoice_number} mono />
            <Field label="Purchase date" value={detail.extracted.purchase_date} mono />
            <Field label="Invoice total" value={fmtMoney(detail.extracted.total_amount, detail.extracted.currency)} mono />
            <Field label="Damage" value={`${titleCase(detail.extracted.claimed_damage_type)} · ${titleCase(detail.extracted.damage_severity)}`} />
            <Field
              label="OCR confidence"
              value={
                <span className={clsx("font-mono", detail.extracted.ocr_confidence >= 0.85 ? "text-ok" : "text-warn")}>
                  {fmtPct(detail.extracted.ocr_confidence)}
                </span>
              }
            />
          </dl>
          {detail.extracted.items.length > 0 && (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {detail.extracted.items.map((item, i) => (
                <li key={`${item.name}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-ink-dim">
                    {item.qty} × {item.name}
                  </span>
                  <span className="shrink-0 font-mono text-ink">{fmtMoney(item.price, detail.extracted?.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {/* Policy citations */}
      <Section icon={Library} title="Policy citations" right={<span className="text-xs text-ink-faint">BM25 + vector · RRF</span>}>
        {detail.citations.length === 0 ? (
          <p className="text-sm text-ink-faint">No policy clauses were retrieved for this claim.</p>
        ) : (
          <ul className="space-y-2">
            {detail.citations.map((c) => (
              <CitationRow key={c.chunk_id} citation={c} />
            ))}
          </ul>
        )}
      </Section>
    </motion.div>
  );
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function Section({
  icon: Icon,
  title,
  right,
  children,
}: {
  icon: typeof Gavel;
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Icon className="size-4 text-brand" aria-hidden />
          {title}
        </h3>
        {right}
      </div>
      {children}
    </Card>
  );
}

function MetaCell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <dt className="text-ink-faint">{label}</dt>
      <dd className="flex min-w-0">{value}</dd>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className={clsx("mt-0.5 truncate text-ink", mono && "font-mono text-[13px]")}>{value}</dd>
    </div>
  );
}

function Signal({ label, value, bad }: { label: string; value: string; bad: boolean }) {
  const t = TONES[bad ? "bad" : "ok"];
  return (
    <div className={clsx("rounded-xl border px-3 py-2.5", t.bg, t.border)}>
      <p className="text-[11px] text-ink-dim">{label}</p>
      <p className={clsx("mt-0.5 font-mono text-sm font-semibold", t.text)}>{value}</p>
    </div>
  );
}

function RuleRow({ rule, index }: { rule: RuleResult; index: number }) {
  const tone = rule.passed ? "ok" : rule.severity === "CRITICAL" ? "bad" : "warn";
  const t = TONES[tone];
  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.045 }}
      className={clsx("rounded-xl border p-3", rule.passed ? "border-line bg-surface-2/50" : [t.border, t.bg])}
    >
      <div className="flex items-start gap-3">
        <span className={clsx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", t.solid)} aria-hidden>
          {rule.passed ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-medium text-ink">{rule.rule_name}</p>
            <span className="sr-only">{rule.passed ? "Passed" : "Failed"}</span>
            {!rule.passed && (
              <Badge tone={tone} className="px-2 py-0 text-[10px] uppercase tracking-wide">
                {rule.severity}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-sm leading-snug text-ink-dim">{rule.message}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Mono title="Observed value">got: {rule.actual_value}</Mono>
            <Mono title="Required value">need: {rule.expected_value}</Mono>
          </div>
        </div>
      </div>
    </motion.li>
  );
}

function CitationRow({ citation }: { citation: PolicyCitation }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-line bg-surface-2/50">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 rounded-xl p-3 text-left transition hover:bg-white/[0.03]"
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{citation.section_title}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Mono title="Reciprocal Rank Fusion score" className="text-brand">
              RRF {citation.rrf_score.toFixed(4)}
            </Mono>
            {citation.bm25_rank !== null && <Mono title="Lexical (BM25) rank">BM25 #{citation.bm25_rank}</Mono>}
            {citation.vector_rank !== null && <Mono title="Vector similarity rank">Vector #{citation.vector_rank}</Mono>}
          </div>
        </div>
        <ChevronDown className={clsx("mt-1 size-4 shrink-0 text-ink-faint transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
            <blockquote className="mx-3 mb-3 border-l-2 border-brand/50 pl-3 text-sm leading-relaxed text-ink-dim">
              {citation.content}
            </blockquote>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
