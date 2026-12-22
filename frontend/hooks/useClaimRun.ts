"use client";

import { useCallback, useRef, useState } from "react";
import { api, errorMessage, notifyRefresh } from "@/lib/api";
import type {
  ClaimDetail,
  ClaimSubmitResponse,
  PipelineStage,
  StageEvent,
} from "@/lib/types";

export type RunPhase = "idle" | "submitting" | "streaming" | "done" | "error";

export interface RunState {
  phase: RunPhase;
  claimId: string | null;
  events: Partial<Record<PipelineStage, StageEvent>>;
  detail: ClaimDetail | null;
  error: string | null;
}

const INITIAL: RunState = { phase: "idle", claimId: null, events: {}, detail: null, error: null };

/** Minimum gap between revealed stages so the stepper animates even when the backend is instant. */
const REVEAL_GAP_MS = 380;

/**
 * Drives one claim verification run end to end.
 *
 * Important backend behaviour: GET /claims/{id}/stream *executes* the pipeline as it is consumed.
 * Therefore we (a) close the EventSource the moment `complete` arrives — otherwise the browser's
 * automatic reconnect would run the pipeline a second time — and (b) start the stream from an event
 * handler rather than an effect, so navigating to another tab (Next keeps hidden routes alive but
 * tears down their effects) never drops the connection mid-run.
 */
export function useClaimRun() {
  const [state, setState] = useState<RunState>(INITIAL);

  const sourceRef = useRef<EventSource | null>(null);
  const queueRef = useRef<StageEvent[]>([]);
  const completeRef = useRef<ClaimDetail | null>(null);
  const timerRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const runIdRef = useRef(0);

  const teardown = useCallback(() => {
    sourceRef.current?.close();
    sourceRef.current = null;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    queueRef.current = [];
    completeRef.current = null;
  }, []);

  const finish = useCallback((runId: number, patch: Partial<RunState>) => {
    if (runId !== runIdRef.current || finishedRef.current) return;
    finishedRef.current = true;
    sourceRef.current?.close();
    sourceRef.current = null;
    setState((s) => ({ ...s, ...patch }));
    notifyRefresh();
  }, []);

  const drain = useCallback(
    (runId: number) => {
      if (timerRef.current !== null || runId !== runIdRef.current) return;

      const step = () => {
        timerRef.current = null;
        if (runId !== runIdRef.current) return;

        const next = queueRef.current.shift();
        if (next) {
          setState((s) => ({ ...s, events: { ...s.events, [next.stage]: next } }));
          timerRef.current = window.setTimeout(step, REVEAL_GAP_MS);
          return;
        }
        if (completeRef.current) {
          finish(runId, { phase: "done", detail: completeRef.current });
        }
      };
      // First stage appears immediately; the rest are paced.
      step();
    },
    [finish],
  );

  const recoverFromDrop = useCallback(
    async (runId: number, claimId: string, fallback: string) => {
      try {
        const detail = await api.getClaim(claimId);
        if (detail.status !== "PROCESSING" && detail.status !== "PENDING") {
          finish(runId, { phase: "done", detail });
          return;
        }
      } catch {
        /* fall through to error */
      }
      finish(runId, { phase: "error", error: fallback });
    },
    [finish],
  );

  const openStream = useCallback(
    (runId: number, res: ClaimSubmitResponse) => {
      const source = new EventSource(api.streamUrl(res.stream_url));
      sourceRef.current = source;

      source.addEventListener("stage", (e) => {
        if (runId !== runIdRef.current) return;
        try {
          queueRef.current.push(JSON.parse((e as MessageEvent<string>).data) as StageEvent);
          drain(runId);
        } catch {
          /* ignore malformed frame */
        }
      });

      source.addEventListener("complete", (e) => {
        if (runId !== runIdRef.current) return;
        // Close first: prevents EventSource auto-reconnect from re-running the pipeline.
        source.close();
        try {
          completeRef.current = JSON.parse((e as MessageEvent<string>).data) as ClaimDetail;
          drain(runId);
        } catch {
          void recoverFromDrop(runId, res.claim_id, "Received an unreadable result from the server.");
        }
      });

      source.onerror = () => {
        if (runId !== runIdRef.current || finishedRef.current || completeRef.current) return;
        // Never let the browser auto-reconnect (that would re-execute the pipeline).
        source.close();
        void recoverFromDrop(
          runId,
          res.claim_id,
          "The live connection dropped before the verification finished. Please run it again.",
        );
      };
    },
    [drain, recoverFromDrop],
  );

  const start = useCallback(
    async (submit: () => Promise<ClaimSubmitResponse>) => {
      teardown();
      finishedRef.current = false;
      const runId = ++runIdRef.current;
      setState({ ...INITIAL, phase: "submitting" });

      try {
        const res = await submit();
        if (runId !== runIdRef.current) return;
        setState({ ...INITIAL, phase: "streaming", claimId: res.claim_id });
        openStream(runId, res);
      } catch (err) {
        if (runId !== runIdRef.current) return;
        finishedRef.current = true;
        setState({ ...INITIAL, phase: "error", error: errorMessage(err) });
      }
    },
    [openStream, teardown],
  );

  const reset = useCallback(() => {
    runIdRef.current += 1;
    finishedRef.current = true;
    teardown();
    setState(INITIAL);
  }, [teardown]);

  /** Replace the final detail (e.g. after a human review) without re-running anything. */
  const applyDetail = useCallback((detail: ClaimDetail) => {
    setState((s) => (s.claimId === detail.claim_id ? { ...s, detail } : s));
    notifyRefresh();
  }, []);

  return { state, start, reset, applyDetail };
}
