import {
  Check,
  CircleDashed,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  type LucideIcon,
} from "lucide-react";
import type { ClaimStatus } from "./types";

export type Tone = "ok" | "bad" | "warn" | "info" | "neutral" | "brand";

// Full class strings so Tailwind can statically detect every utility.
export const TONES: Record<
  Tone,
  { text: string; bg: string; border: string; ring: string; dot: string; solid: string; glow: string }
> = {
  ok: {
    text: "text-ok",
    bg: "bg-ok/10",
    border: "border-ok/30",
    ring: "ring-ok/40",
    dot: "bg-ok",
    solid: "bg-ok text-bg",
    glow: "shadow-[0_0_60px_-18px] shadow-ok/50",
  },
  bad: {
    text: "text-bad",
    bg: "bg-bad/10",
    border: "border-bad/30",
    ring: "ring-bad/40",
    dot: "bg-bad",
    solid: "bg-bad text-bg",
    glow: "shadow-[0_0_60px_-18px] shadow-bad/50",
  },
  warn: {
    text: "text-warn",
    bg: "bg-warn/10",
    border: "border-warn/30",
    ring: "ring-warn/40",
    dot: "bg-warn",
    solid: "bg-warn text-bg",
    glow: "shadow-[0_0_60px_-18px] shadow-warn/50",
  },
  info: {
    text: "text-info",
    bg: "bg-info/10",
    border: "border-info/30",
    ring: "ring-info/40",
    dot: "bg-info",
    solid: "bg-info text-bg",
    glow: "shadow-[0_0_60px_-18px] shadow-info/50",
  },
  brand: {
    text: "text-brand",
    bg: "bg-brand/10",
    border: "border-brand/30",
    ring: "ring-brand/40",
    dot: "bg-brand",
    solid: "bg-brand text-bg",
    glow: "shadow-[0_0_60px_-18px] shadow-brand/50",
  },
  neutral: {
    text: "text-ink-dim",
    bg: "bg-white/5",
    border: "border-line-strong",
    ring: "ring-white/20",
    dot: "bg-ink-faint",
    solid: "bg-ink-dim text-bg",
    glow: "",
  },
};

export interface StatusMeta {
  label: string;
  tone: Tone;
  icon: LucideIcon;
  headline: string;
}

export const STATUS_META: Record<ClaimStatus, StatusMeta> = {
  APPROVED: {
    label: "Approved",
    tone: "ok",
    icon: ShieldCheck,
    headline: "Claim approved",
  },
  REJECTED: {
    label: "Rejected",
    tone: "bad",
    icon: ShieldX,
    headline: "Claim rejected",
  },
  NEEDS_REVIEW: {
    label: "Needs review",
    tone: "warn",
    icon: ShieldAlert,
    headline: "Escalated to human review",
  },
  PROCESSING: {
    label: "Processing",
    tone: "info",
    icon: LoaderCircle,
    headline: "Processing claim",
  },
  PENDING: {
    label: "Pending",
    tone: "neutral",
    icon: CircleDashed,
    headline: "Waiting to start",
  },
};

export const RULE_ICON = Check;

/** Hex values for Recharts (SVG attributes), kept in sync with the tokens in globals.css. */
export const CHART = {
  baseline: "#5d6b88",
  system: "#8b9cff",
  ok: "#34d399",
  bad: "#fb7185",
  grid: "#1a2336",
  axis: "#66738e",
  tooltipBg: "#0d1321",
  tooltipBorder: "#28334d",
} as const;
