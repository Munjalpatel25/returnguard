import {
  BookMarked,
  Fingerprint,
  Gavel,
  ScanSearch,
  ScanText,
  Scale,
  type LucideIcon,
} from "lucide-react";
import type { ClaimStatus, PipelineStage, Preset, RuleResult, StageEvent } from "./types";
import type { Tone } from "./theme";

export interface StageDef {
  id: PipelineStage;
  title: string;
  blurb: string;
  icon: LucideIcon;
}

export const STAGES: StageDef[] = [
  {
    id: "duplicate_check",
    title: "Duplicate evidence check",
    blurb: "SHA-256 and perceptual pHash against every prior claim",
    icon: Fingerprint,
  },
  {
    id: "sanitizer",
    title: "Prompt-injection sanitizer",
    blurb: "Strips adversarial directives from claim text and PDFs",
    icon: ScanSearch,
  },
  {
    id: "extraction",
    title: "Multimodal extraction",
    blurb: "Schema-constrained LLM reads the receipt and photo",
    icon: ScanText,
  },
  {
    id: "policy_rag",
    title: "Hybrid policy retrieval",
    blurb: "BM25 plus vector search fused with Reciprocal Rank Fusion",
    icon: BookMarked,
  },
  {
    id: "rule_engine",
    title: "Deterministic rule engine",
    blurb: "Plain Python rules decide. The LLM never approves a claim",
    icon: Scale,
  },
  {
    id: "decision",
    title: "Final decision",
    blurb: "Approve, reject, or escalate to a human reviewer",
    icon: Gavel,
  },
];

/** Tone of a finished stage, derived from the event the backend sent. */
export function stageTone(ev: StageEvent): Tone {
  if (ev.passed) return "ok";
  switch (ev.stage) {
    case "duplicate_check":
      return "bad";
    case "sanitizer":
    case "extraction":
      return "warn";
    case "rule_engine": {
      const rules = ev.data.rule_results as RuleResult[] | undefined;
      return rules?.some((r) => !r.passed && r.severity === "CRITICAL") ? "bad" : "warn";
    }
    case "decision":
      return ev.data.status === "REJECTED" ? "bad" : "warn";
    default:
      return "warn";
  }
}

export function expectedFromBadge(badge: Preset["badge"]): ClaimStatus | null {
  if (/NEEDS_REVIEW/i.test(badge)) return "NEEDS_REVIEW";
  if (/REJECTED/i.test(badge)) return "REJECTED";
  if (/APPROVED/i.test(badge)) return "APPROVED";
  return null;
}
