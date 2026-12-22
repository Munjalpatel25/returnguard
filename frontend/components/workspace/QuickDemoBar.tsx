"use client";

import clsx from "clsx";
import { motion } from "framer-motion";
import { FlaskConical, Zap } from "lucide-react";
import type { Preset, ClaimStatus } from "@/lib/types";
import { expectedFromBadge } from "@/lib/stages";
import { STATUS_META, TONES } from "@/lib/theme";
import { ErrorBanner, Skeleton } from "@/components/ui";

export function QuickDemoBar({
  presets,
  error,
  onRetry,
  activePreset,
  busy,
  onRun,
}: {
  presets: Preset[] | null;
  error: string | null;
  onRetry: () => void;
  activePreset: string | null;
  busy: boolean;
  onRun: (preset: Preset) => void;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface/70 p-4 backdrop-blur-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-brand/15 text-brand">
            <Zap className="size-4" aria-hidden />
          </span>
          <h2 className="text-sm font-semibold text-ink">Quick demo</h2>
          <span className="hidden text-sm text-ink-dim sm:inline">
            One click runs the full pipeline. No upload needed.
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
          <FlaskConical className="size-3.5" aria-hidden />
          Evidence is generated server-side
        </span>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={onRetry} />
      ) : !presets ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[74px]" />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {presets.map((p) => {
            const expected: ClaimStatus | null = expectedFromBadge(p.badge);
            const tone = expected ? STATUS_META[expected].tone : "neutral";
            const active = activePreset === p.preset_id;
            return (
              <li key={p.preset_id}>
                <motion.button
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onRun(p)}
                  disabled={busy}
                  aria-pressed={active}
                  className={clsx(
                    "group flex h-full w-full flex-col items-start gap-2 rounded-xl border p-3 text-left transition",
                    "disabled:cursor-not-allowed disabled:opacity-55",
                    active
                      ? "border-brand/60 bg-brand/10"
                      : "border-line-strong bg-surface-2 hover:border-brand/40 hover:bg-surface-3",
                  )}
                >
                  <span className="text-sm font-semibold text-ink">{p.label}</span>
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1.5 text-[11px] font-medium",
                      TONES[tone].text,
                    )}
                  >
                    <span className={clsx("size-1.5 rounded-full", TONES[tone].dot)} aria-hidden />
                    {p.badge.replace(/^Expected:\s*/i, "")}
                  </span>
                </motion.button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
