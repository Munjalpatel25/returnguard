"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, ClipboardCheck, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DecisionCard } from "@/components/DecisionCard";
import { Button, Card, EmptyState, ErrorBanner, Mono, PageTitle, Skeleton, StatusBadge } from "@/components/ui";
import { api, errorMessage, notifyRefresh, REFRESH_EVENT } from "@/lib/api";
import { fmtMs, timeAgo, titleCase } from "@/lib/format";
import type { ClaimDetail, ClaimStatus } from "@/lib/types";

const PAGE_SIZE = 20;

type Filter = ClaimStatus | "ALL";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "NEEDS_REVIEW", label: "Needs review" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
  { id: "PROCESSING", label: "Processing" },
];

export function QueueView() {
  const [filter, setFilter] = useState<Filter>("NEEDS_REVIEW");
  const [offset, setOffset] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [items, setItems] = useState<ClaimDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ClaimDetail | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.listClaims({
          status: filter === "ALL" ? null : filter,
          limit: PAGE_SIZE,
          offset,
        });
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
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
  }, [filter, offset, nonce]);

  // Pick up claims created or reviewed elsewhere in the app.
  useEffect(() => {
    const onRefresh = () => setNonce((n) => n + 1);
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(REFRESH_EVENT, onRefresh);
  }, []);

  const reload = () => {
    setLoading(true);
    setNonce((n) => n + 1);
  };

  const changeFilter = (next: Filter) => {
    if (next === filter) return;
    setLoading(true);
    setOffset(0);
    setFilter(next);
  };

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const onReviewed = (updated: ClaimDetail) => {
    setSelected(updated);
    notifyRefresh();
  };

  return (
    <div>
      <PageTitle
        title="Review queue"
        subtitle="Claims the automation escalated, plus a full history. Open any claim for its complete audit trail."
        right={
          <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading && items.length > 0}>
            Refresh
          </Button>
        }
      />

      <div role="tablist" aria-label="Filter claims by status" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = f.id === filter;
          return (
            <button
              key={f.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => changeFilter(f.id)}
              className={clsx(
                "flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition",
                active
                  ? "border-brand/50 bg-brand/15 text-ink"
                  : "border-line bg-surface/60 text-ink-dim hover:border-line-strong hover:text-ink",
              )}
            >
              {f.label}
              {active && !loading && !error && (
                <span className="rounded-full bg-brand/25 px-1.5 font-mono text-[11px] leading-5 text-brand">{total}</span>
              )}
            </button>
          );
        })}
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} className="mb-4" />}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-faint">
                <th scope="col" className="px-5 py-3 font-medium">Claim</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">Customer statement</th>
                <th scope="col" className="hidden px-3 py-3 font-medium lg:table-cell">Scenario</th>
                <th scope="col" className="hidden px-3 py-3 text-right font-medium sm:table-cell">Latency</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0
                ? Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td colSpan={6} className="px-5 py-3.5">
                        <Skeleton className="h-8 w-full" />
                      </td>
                    </tr>
                  ))
                : items.map((c) => (
                    <tr
                      key={c.claim_id}
                      onClick={() => setSelected(c)}
                      className="cursor-pointer border-b border-line transition last:border-0 hover:bg-white/[0.03]"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(c);
                          }}
                          className="flex flex-col items-start gap-1 text-left"
                          aria-label={`Open claim ${c.claim_id}`}
                        >
                          <Mono className="text-ink">{c.claim_id}</Mono>
                          <span className="text-xs text-ink-faint">{c.order_id}</span>
                        </button>
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="hidden max-w-[320px] px-3 py-3.5 md:table-cell">
                        <p className="line-clamp-2 text-ink-dim">{c.customer_reason}</p>
                      </td>
                      <td className="hidden px-3 py-3.5 text-ink-dim lg:table-cell">
                        {c.scenario_tag ? titleCase(c.scenario_tag) : <span className="text-ink-faint">Manual</span>}
                      </td>
                      <td className="hidden px-3 py-3.5 text-right sm:table-cell">
                        <Mono>{c.total_latency_ms > 0 ? fmtMs(c.total_latency_ms) : "–"}</Mono>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right text-ink-dim">{timeAgo(c.created_at)}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>

        {!loading && !error && items.length === 0 && (
          <EmptyState
            icon={ClipboardCheck}
            title={filter === "NEEDS_REVIEW" ? "Nothing needs review" : "No claims here yet"}
            body={
              filter === "NEEDS_REVIEW"
                ? "Escalated claims land here. Run the Prompt Injection demo to see one."
                : "Run a verification and it will show up in this list."
            }
            action={
              <Link
                href="/"
                className="mt-1 inline-flex h-10 items-center rounded-xl bg-brand-strong px-4 text-sm font-medium text-white transition hover:bg-brand"
              >
                Verify a claim
              </Link>
            }
          />
        )}

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
            <span className="text-ink-dim">
              Page <span className="font-mono text-ink">{page}</span> of <span className="font-mono text-ink">{pages}</span>
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                icon={ChevronLeft}
                className="h-9"
                disabled={offset === 0 || loading}
                onClick={() => {
                  setLoading(true);
                  setOffset(Math.max(0, offset - PAGE_SIZE));
                }}
              >
                Prev
              </Button>
              <Button
                variant="secondary"
                className="h-9"
                disabled={offset + PAGE_SIZE >= total || loading}
                onClick={() => {
                  setLoading(true);
                  setOffset(offset + PAGE_SIZE);
                }}
              >
                Next
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <AnimatePresence>
        {selected && <ClaimDrawer key={selected.claim_id} claim={selected} onClose={() => setSelected(null)} onUpdated={onReviewed} />}
      </AnimatePresence>
    </div>
  );
}

function ClaimDrawer({
  claim,
  onClose,
  onUpdated,
}: {
  claim: ClaimDetail;
  onClose: () => void;
  onUpdated: (next: ClaimDetail) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose],
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onKey]);

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-bg/70 backdrop-blur-sm"
        aria-hidden
      />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={`Claim ${claim.claim_id}`}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 34 }}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[640px] flex-col border-l border-line-strong bg-bg shadow-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-ink-faint">Claim audit trail</p>
            <h2 className="truncate font-mono text-sm font-semibold text-ink">{claim.claim_id}</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close claim details"
            className="grid size-9 place-items-center rounded-lg border border-line-strong text-ink-dim transition hover:bg-white/5 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          <DecisionCard detail={claim} onUpdated={onUpdated} />
        </div>
      </motion.aside>
    </>
  );
}
