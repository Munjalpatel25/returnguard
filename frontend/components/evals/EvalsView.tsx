"use client";

import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, BarChart3, Info, RefreshCw, Target, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, Card, CardHeader, ErrorBanner, PageTitle, Skeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmtDateTime, fmtMs, fmtPct, titleCase } from "@/lib/format";
import { CHART } from "@/lib/theme";
import type { EvalReport } from "@/lib/types";

export function EvalsView() {
  const [report, setReport] = useState<EvalReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.evals();
        if (cancelled) return;
        setReport(res);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const rerun = () => {
    setLoading(true);
    setNonce((n) => n + 1);
  };

  return (
    <div>
      <PageTitle
        title="Eval benchmarks"
        subtitle="Baseline single-prompt LLM versus the full ReturnGuard pipeline across stratified fraud and policy scenarios."
        right={
          <Button variant="secondary" icon={RefreshCw} onClick={rerun} loading={loading && report !== null}>
            Re-run benchmark
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={rerun} className="mb-5" />}

      {!report && !error && <EvalsSkeleton />}

      {report && (
        <div className="space-y-5">
          <MethodologyNote report={report} />
          <Kpis report={report} />
          <div className="grid gap-5 xl:grid-cols-2">
            <MetricsChart report={report} />
            <CategoryChart report={report} />
          </div>
          <LatencyCard report={report} />
        </div>
      )}
    </div>
  );
}

function MethodologyNote({ report }: { report: EvalReport }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info/10 px-5 py-4 text-sm leading-relaxed text-ink-dim">
      <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
      <p>
        <span className="font-medium text-ink">How to read this.</span> ReturnGuard figures are recomputed by the backend on
        every load: the deterministic rule engine runs over{" "}
        <span className="font-mono text-ink">{report.dataset_size}</span> labelled synthetic claims. Baseline figures are fixed reference
        values returned by the API, not a measured single-prompt run. Last computed {fmtDateTime(report.last_run_at)}.
      </p>
    </div>
  );
}

function Kpis({ report }: { report: EvalReport }) {
  const { baseline: b, full_system: s } = report;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="Macro-F1" system={s.macro_f1} baseline={b.macro_f1} kind="pct" higherIsBetter />
      <Kpi label="Fraud catch rate" system={s.fraud_catch_rate} baseline={b.fraud_catch_rate} kind="pct" higherIsBetter />
      <Kpi label="False-approval rate" system={s.false_approval_rate} baseline={b.false_approval_rate} kind="pct" higherIsBetter={false} />
      <Kpi label="P95 latency" system={s.p95_latency_ms} baseline={b.p95_latency_ms} kind="ms" higherIsBetter={false} />
    </div>
  );
}

function Kpi({
  label,
  system,
  baseline,
  kind,
  higherIsBetter,
}: {
  label: string;
  system: number;
  baseline: number;
  kind: "pct" | "ms";
  higherIsBetter: boolean;
}) {
  const fmt = (v: number) => (kind === "pct" ? fmtPct(v) : fmtMs(v));
  const diff = system - baseline;
  const improved = higherIsBetter ? diff > 0 : diff < 0;
  const flat = Math.abs(diff) < 1e-9;
  const delta =
    kind === "pct"
      ? `${diff > 0 ? "+" : "−"}${Math.abs(diff * 100).toFixed(0)} pts`
      : `${diff > 0 ? "+" : "−"}${Math.abs(baseline === 0 ? 0 : (diff / baseline) * 100).toFixed(0)}%`;

  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-ink-dim">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="font-mono text-3xl font-semibold tracking-tight text-ink">{fmt(system)}</p>
        {!flat && (
          <span
            className={clsx(
              "mb-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
              improved ? "border-ok/30 bg-ok/10 text-ok" : "border-bad/30 bg-bad/10 text-bad",
            )}
          >
            {diff > 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
            {delta}
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-faint">
        Baseline <span className="font-mono text-ink-dim">{fmt(baseline)}</span>
      </p>
    </Card>
  );
}

const tooltipStyle = {
  background: CHART.tooltipBg,
  border: `1px solid ${CHART.tooltipBorder}`,
  borderRadius: 12,
  color: "#e8edf7",
  fontSize: 12,
} as const;

function MetricsChart({ report }: { report: EvalReport }) {
  const { baseline: b, full_system: s } = report;
  const data = [
    { name: "Macro-F1", baseline: b.macro_f1 * 100, system: s.macro_f1 * 100 },
    { name: "Accuracy", baseline: b.accuracy * 100, system: s.accuracy * 100 },
    { name: "Fraud catch", baseline: b.fraud_catch_rate * 100, system: s.fraud_catch_rate * 100 },
    { name: "False approvals", baseline: b.false_approval_rate * 100, system: s.false_approval_rate * 100 },
  ];
  return (
    <Card>
      <CardHeader icon={BarChart3} title="Headline metrics" subtitle="Percent, baseline vs ReturnGuard. Lower is better for false approvals." />
      <div className="h-[300px] p-4" role="img" aria-label="Grouped bar chart comparing baseline and ReturnGuard on headline metrics">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={4}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} unit="%" />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={tooltipStyle}
              formatter={(v) => `${Number(v).toFixed(0)}%`}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: CHART.axis }} />
            <Bar dataKey="baseline" name="Baseline" fill={CHART.baseline} radius={[6, 6, 0, 0]} maxBarSize={36} />
            <Bar dataKey="system" name="ReturnGuard" fill={CHART.system} radius={[6, 6, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function CategoryChart({ report }: { report: EvalReport }) {
  const data = report.by_category.map((c) => ({
    name: titleCase(c.category),
    baseline: c.baseline_f1 * 100,
    system: c.system_f1 * 100,
  }));
  return (
    <Card>
      <CardHeader icon={Target} title="Accuracy by scenario" subtitle="Per-category score. Baselines collapse on adversarial cases." />
      <div className="h-[300px] p-4" role="img" aria-label="Grouped bar chart of accuracy per scenario category">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barGap={3}>
            <CartesianGrid stroke={CHART.grid} horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} unit="%" />
            <YAxis type="category" dataKey="name" width={118} tick={{ fill: CHART.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={tooltipStyle}
              formatter={(v) => `${Number(v).toFixed(0)}%`}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: CHART.axis }} />
            <Bar dataKey="baseline" name="Baseline" fill={CHART.baseline} radius={[0, 6, 6, 0]} maxBarSize={14} />
            <Bar dataKey="system" name="ReturnGuard" fill={CHART.system} radius={[0, 6, 6, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function LatencyCard({ report }: { report: EvalReport }) {
  const { baseline: b, full_system: s } = report;
  const max = Math.max(b.p95_latency_ms, s.p95_latency_ms, 1);
  const rows = [
    { label: "Baseline single prompt", value: b.p95_latency_ms, color: "bg-[#5d6b88]" },
    { label: "ReturnGuard pipeline", value: s.p95_latency_ms, color: "bg-brand" },
  ];
  return (
    <Card>
      <CardHeader
        icon={Timer}
        title="P95 latency and retrieval"
        subtitle="Lower latency is better. Citation recall@3 measures whether the right policy clause was retrieved."
        right={
          <div className="text-right">
            <p className="text-[11px] text-ink-faint">Citation recall@3</p>
            <p className="font-mono text-lg font-semibold text-ink">{fmtPct(s.citation_recall_at_3)}</p>
          </div>
        }
      />
      <div className="space-y-4 p-5">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="text-ink-dim">{r.label}</span>
              <span className="font-mono text-ink">{fmtMs(r.value)}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
              <div
                className={clsx("h-full rounded-full transition-[width] duration-700", r.color)}
                style={{ width: `${(r.value / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function EvalsSkeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading benchmarks">
      <Skeleton className="h-16 w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[118px]" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-[372px]" />
        <Skeleton className="h-[372px]" />
      </div>
    </div>
  );
}
