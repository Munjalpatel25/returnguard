"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, LoaderCircle, TriangleAlert, Workflow, X } from "lucide-react";
import { useState } from "react";
import { Badge, Card, CardHeader, ErrorBanner, Mono } from "@/components/ui";
import { fmtMs, titleCase } from "@/lib/format";
import { STAGES, stageTone } from "@/lib/stages";
import { TONES, type Tone } from "@/lib/theme";
import type { RunState } from "@/hooks/useClaimRun";
import type { StageEvent } from "@/lib/types";

type NodeState = "pending" | "running" | "done" | "failed";

export function PipelineStepper({ run }: { run: RunState }) {
  const active = run.phase === "submitting" || run.phase === "streaming";
  const firstOpenIndex = STAGES.findIndex((s) => !run.events[s.id]);
  const totalMs = Object.values(run.events).reduce((sum, ev) => sum + (ev?.latency_ms ?? 0), 0);
  const doneCount = Object.keys(run.events).length;

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={Workflow}
        title="Live verification pipeline"
        subtitle="Streamed from the backend as each stage completes"
        right={
          run.phase === "idle" ? (
            <Badge tone="neutral">Idle</Badge>
          ) : active ? (
            <Badge tone="info" dot>
              Running · {doneCount}/{STAGES.length}
            </Badge>
          ) : run.phase === "error" ? (
            <Badge tone="bad" dot>
              Interrupted
            </Badge>
          ) : (
            <Badge tone="ok" dot>
              Complete · <span className="font-mono">{fmtMs(totalMs)}</span>
            </Badge>
          )
        }
      />

      <div className="flex-1 p-5">
        {run.phase === "error" && run.error && <ErrorBanner message={run.error} className="mb-4" />}

        {run.phase === "idle" && (
          <p className="mb-4 rounded-xl border border-line bg-surface-2/60 px-4 py-3 text-sm text-ink-dim">
            Pick a demo scenario or submit your own claim. Each stage below lights up live as the backend finishes it.
          </p>
        )}

        <ol className="relative">
          {STAGES.map((stage, i) => {
            const ev = run.events[stage.id];
            let state: NodeState = "pending";
            if (ev) state = stageTone(ev) === "ok" ? "done" : "failed";
            else if (active && i === firstOpenIndex) state = "running";
            else if (run.phase === "error" && i === firstOpenIndex) state = "failed";

            return (
              <StageRow
                key={stage.id}
                index={i}
                isLast={i === STAGES.length - 1}
                title={stage.title}
                blurb={stage.blurb}
                icon={stage.icon}
                state={state}
                event={ev}
              />
            );
          })}
        </ol>
      </div>
    </Card>
  );
}

function StageRow({
  index,
  isLast,
  title,
  blurb,
  icon: Icon,
  state,
  event,
}: {
  index: number;
  isLast: boolean;
  title: string;
  blurb: string;
  icon: (typeof STAGES)[number]["icon"];
  state: NodeState;
  event?: StageEvent;
}) {
  const [open, setOpen] = useState(false);
  const tone: Tone = event ? stageTone(event) : state === "running" ? "info" : "neutral";
  const t = TONES[tone];
  const hasData = event && Object.keys(event.data).length > 0;

  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {!isLast && (
        <span
          className={clsx(
            "absolute left-[17px] top-9 h-[calc(100%-2.25rem)] w-px transition-colors duration-500",
            state === "done" || state === "failed" ? "bg-line-strong" : "bg-line",
          )}
          aria-hidden
        />
      )}

      <motion.span
        key={state}
        initial={state === "done" || state === "failed" ? { scale: 0.6 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
        className={clsx(
          "relative z-10 grid size-9 shrink-0 place-items-center rounded-full border transition-colors",
          state === "pending" && "border-line-strong bg-surface-2 text-ink-faint",
          state === "running" && "animate-pulse-ring border-info/50 bg-info/15 text-info",
          (state === "done" || state === "failed") && [t.border, t.bg, t.text],
        )}
        aria-hidden
      >
        {state === "running" ? (
          <LoaderCircle className="size-[18px] animate-spin" />
        ) : state === "done" ? (
          <Check className="size-[18px]" strokeWidth={2.6} />
        ) : state === "failed" ? (
          tone === "bad" ? (
            <X className="size-[18px]" strokeWidth={2.6} />
          ) : (
            <TriangleAlert className="size-[18px]" />
          )
        ) : (
          <Icon className="size-[17px]" />
        )}
      </motion.span>

      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3
            className={clsx(
              "text-sm font-semibold transition-colors",
              state === "pending" ? "text-ink-dim" : "text-ink",
            )}
          >
            <span className="mr-1.5 font-mono text-[11px] text-ink-faint">{String(index + 1).padStart(2, "0")}</span>
            {title}
          </h3>
          {event && (
            <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}>
              <Mono className={clsx(t.text, t.border)}>{fmtMs(event.latency_ms)}</Mono>
            </motion.span>
          )}
          {state === "running" && <span className="text-xs text-info">working…</span>}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {event ? (
            <motion.div
              key="summary"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-1"
            >
              <p className="text-sm leading-relaxed text-ink-dim">{event.summary}</p>
              {hasData && (
                <button
                  type="button"
                  onClick={() => setOpen((o) => !o)}
                  aria-expanded={open}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-md text-xs font-medium text-brand transition hover:text-ink"
                >
                  {open ? "Hide" : "Show"} stage details
                  <ChevronDown className={clsx("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
                </button>
              )}
              <AnimatePresence initial={false}>
                {open && event && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <StageData data={event.data} />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ) : (
            <motion.p key="blurb" className="mt-1 text-sm text-ink-faint">
              {blurb}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

function StageData({ data }: { data: Record<string, unknown> }) {
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-xl border border-line bg-bg/50 p-3 sm:grid-cols-2">
      {Object.entries(data).map(([key, value]) => (
        <div key={key} className="flex min-w-0 items-baseline justify-between gap-3 text-xs">
          <dt className="shrink-0 text-ink-faint">{titleCase(key)}</dt>
          <dd className="min-w-0 truncate text-right font-mono text-ink-dim" title={formatValue(value)}>
            {formatValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "–";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  return "{…}";
}
