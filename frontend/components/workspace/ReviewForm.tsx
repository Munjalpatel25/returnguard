"use client";

import clsx from "clsx";
import { Check, ShieldAlert, X } from "lucide-react";
import { useId, useState } from "react";
import { Button, Card, ErrorBanner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { ClaimDetail, FinalDecision } from "@/lib/types";

const MIN_NOTE = 3;
const MAX_NOTE = 1000;

export function ReviewForm({
  claimId,
  onReviewed,
}: {
  claimId: string;
  onReviewed: (detail: ClaimDetail) => void;
}) {
  const noteId = useId();
  const [decision, setDecision] = useState<FinalDecision | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = note.trim();
  const valid = decision !== null && trimmed.length >= MIN_NOTE && trimmed.length <= MAX_NOTE;

  const submit = async () => {
    if (!decision || !valid) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await api.reviewClaim(claimId, decision, trimmed);
      onReviewed(updated);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card tone="warn" className="p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warn/15 text-warn">
          <ShieldAlert className="size-[18px]" aria-hidden />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-ink">Human review required</h3>
          <p className="mt-0.5 text-sm text-ink-dim">
            Automation paused on a safety threshold. Record your decision and the reason. Both are written to the audit log.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Review decision">
        <DecisionOption
          active={decision === "APPROVED"}
          tone="ok"
          label="Approve"
          icon={Check}
          onClick={() => setDecision("APPROVED")}
        />
        <DecisionOption
          active={decision === "REJECTED"}
          tone="bad"
          label="Reject"
          icon={X}
          onClick={() => setDecision("REJECTED")}
        />
      </div>

      <div className="mt-3">
        <label htmlFor={noteId} className="mb-1.5 flex items-center justify-between text-xs font-medium text-ink-dim">
          <span>Reviewer note (required)</span>
          <span className={clsx("font-mono", note.length > MAX_NOTE ? "text-bad" : "text-ink-faint")}>
            {note.length}/{MAX_NOTE}
          </span>
        </label>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="e.g. Confirmed the override text was injected; rejecting."
          className="w-full resize-y rounded-xl border border-line-strong bg-surface-2 px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint transition focus:border-warn/60 focus:outline-none focus:ring-2 focus:ring-warn/20"
        />
      </div>

      {error && <ErrorBanner message={error} className="mt-3" />}

      <Button
        type="button"
        variant={decision === "REJECTED" ? "bad" : decision === "APPROVED" ? "ok" : "secondary"}
        className="mt-3 w-full"
        loading={submitting}
        disabled={!valid}
        onClick={submit}
      >
        {decision ? `Submit ${decision === "APPROVED" ? "approval" : "rejection"}` : "Choose a decision"}
      </Button>
    </Card>
  );
}

function DecisionOption({
  active,
  tone,
  label,
  icon: Icon,
  onClick,
}: {
  active: boolean;
  tone: "ok" | "bad";
  label: string;
  icon: typeof Check;
  onClick: () => void;
}) {
  const isOk = tone === "ok";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={clsx(
        "flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition active:scale-[0.98]",
        active
          ? isOk
            ? "border-ok/60 bg-ok/15 text-ok"
            : "border-bad/60 bg-bad/15 text-bad"
          : "border-line-strong bg-surface-2 text-ink-dim hover:border-ink-faint hover:text-ink",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {label}
    </button>
  );
}
