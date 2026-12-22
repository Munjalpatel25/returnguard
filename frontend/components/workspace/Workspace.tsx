"use client";

import { motion } from "framer-motion";
import { FileSearch, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DecisionCard } from "@/components/DecisionCard";
import { Card, EmptyState, PageTitle, Skeleton } from "@/components/ui";
import { EvidencePanel, type EvidenceForm } from "@/components/workspace/EvidencePanel";
import { PipelineStepper } from "@/components/workspace/PipelineStepper";
import { QuickDemoBar } from "@/components/workspace/QuickDemoBar";
import { useClaimRun } from "@/hooks/useClaimRun";
import { api, errorMessage } from "@/lib/api";
import type { Health, Preset } from "@/lib/types";

const EMPTY_FORM: EvidenceForm = { orderId: "", reason: "", receipt: null, photo: null };

export function Workspace() {
  const { state: run, start, applyDetail } = useClaimRun();

  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [form, setForm] = useState<EvidenceForm>(EMPTY_FORM);
  const [activePreset, setActivePreset] = useState<Preset | null>(null);
  const decisionRef = useRef<HTMLDivElement>(null);

  const busy = run.phase === "submitting" || run.phase === "streaming";

  const [loadNonce, setLoadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api.presets();
        if (!cancelled) setPresets(list);
      } catch (err) {
        if (!cancelled) setPresetError(errorMessage(err));
      }
      try {
        const h = await api.health();
        if (!cancelled) setHealth(h);
      } catch {
        if (!cancelled) setHealth(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadNonce]);

  // On narrow screens the decision card sits below the stepper; bring it into view when ready.
  useEffect(() => {
    if (run.phase === "done" && window.innerWidth < 1280) {
      decisionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [run.phase]);

  const runPreset = (preset: Preset) => {
    setActivePreset(preset);
    setForm({ orderId: preset.order_id, reason: preset.customer_reason, receipt: null, photo: null });
    void start(() => api.submitPreset(preset.preset_id));
  };

  const submitForm = () => {
    // An untouched preset keeps its server-side demo evidence; anything else goes up as a real claim.
    if (activePreset && !form.receipt && !form.photo) {
      void start(() => api.submitPreset(activePreset.preset_id));
      return;
    }
    void start(() =>
      api.submitManual({
        orderId: form.orderId,
        customerReason: form.reason,
        receipt: form.receipt,
        photo: form.photo,
      }),
    );
  };

  const mockMode = health !== null && (health.llm_mode !== "live" || !Object.values(health.providers).some((p) => p.configured));

  return (
    <div>
      <PageTitle
        title="Verify a claim"
        subtitle="Submit return or warranty evidence and watch ReturnGuard check it for fraud, read it, match it to policy, and decide, with every step auditable."
      />

      <QuickDemoBar
        presets={presets}
        error={presetError}
        onRetry={() => {
          setPresetError(null);
          setLoadNonce((n) => n + 1);
        }}
        activePreset={activePreset?.preset_id ?? null}
        busy={busy}
        onRun={runPreset}
      />

      {mockMode && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-info/25 bg-info/10 px-4 py-2.5 text-xs leading-relaxed text-ink-dim">
          <Info className="mt-0.5 size-3.5 shrink-0 text-info" aria-hidden />
          <span>
            Running on the deterministic mock provider. Uploaded files are still fingerprinted for duplicate
            detection, but field extraction is simulated. Add a Groq key and set <code className="font-mono text-ink">LLM_MODE=live</code> for real
            extraction.
          </span>
        </p>
      )}

      <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-[minmax(300px,350px)_minmax(0,1fr)_minmax(0,1.1fr)]">
        <EvidencePanel
          form={form}
          onChange={setForm}
          onSubmit={submitForm}
          busy={busy}
          presetLabel={activePreset?.label ?? null}
          onClearPreset={() => setActivePreset(null)}
        />

        <div className="xl:sticky xl:top-24 xl:self-start">
          <PipelineStepper run={run} />
        </div>

        <div ref={decisionRef} className="scroll-mt-24 md:col-span-2 xl:col-span-1">
          {run.phase === "done" && run.detail ? (
            <DecisionCard detail={run.detail} onUpdated={applyDetail} />
          ) : busy ? (
            <DecisionSkeleton />
          ) : (
            <Card>
              <EmptyState
                icon={FileSearch}
                title={run.phase === "error" ? "No decision was produced" : "Decision appears here"}
                body={
                  run.phase === "error"
                    ? "The run was interrupted, so there is nothing to audit. Try again from the left."
                    : "You will get a verdict, the rule-by-rule breakdown, extracted evidence, and the exact policy clauses that applied."
                }
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function DecisionSkeleton() {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4" aria-busy aria-label="Waiting for decision">
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-5 w-48" />
          </div>
        </div>
      </Card>
      {[0, 1, 2].map((i) => (
        <Card key={i} className="space-y-3 p-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ))}
    </motion.div>
  );
}
