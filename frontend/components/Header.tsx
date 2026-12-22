"use client";

import clsx from "clsx";
import { BarChart3, ClipboardCheck, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api, REFRESH_EVENT } from "@/lib/api";
import type { Health } from "@/lib/types";
import { TONES, type Tone } from "@/lib/theme";

const NAV = [
  { href: "/", label: "Verify Claim", icon: Sparkles },
  { href: "/queue", label: "Review Queue", icon: ClipboardCheck },
  { href: "/evals", label: "Eval Benchmarks", icon: BarChart3 },
] as const;

interface HealthView {
  tone: Tone;
  label: string;
  detail: string;
}

function describeHealth(health: Health | null, offline: boolean): HealthView {
  if (offline) {
    return { tone: "bad", label: "API offline", detail: "Cannot reach the ReturnGuard backend." };
  }
  if (!health) {
    return { tone: "neutral", label: "Connecting", detail: "Checking backend status." };
  }
  const providers = Object.entries(health.providers);
  const live = providers.filter(([, p]) => p.configured);
  if (health.llm_mode !== "live" || live.length === 0) {
    return {
      tone: "warn",
      label: "Mock Mode",
      detail:
        health.llm_mode === "live"
          ? "Live mode is on but no provider key is configured; using the deterministic mock."
          : "Deterministic mock provider. Set LLM_MODE=live and add a key for real AI.",
    };
  }
  const healthy = live.filter(([, p]) => p.state === "CLOSED");
  if (healthy.length === 0) {
    return { tone: "bad", label: "Providers degraded", detail: "All circuit breakers are open." };
  }
  if (healthy.length < live.length) {
    return { tone: "warn", label: "Partially degraded", detail: "A provider circuit breaker is open; failover is active." };
  }
  const primary = healthy[0][0].replace(/^./, (c) => c.toUpperCase());
  return {
    tone: "ok",
    label: `${primary} Ready`,
    detail: `${live.map(([k]) => k).join(" + ")} online with automatic failover.`,
  };
}

export function Header() {
  const pathname = usePathname();
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  const [reviewCount, setReviewCount] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [h, q] = await Promise.allSettled([
        api.health(),
        api.listClaims({ status: "NEEDS_REVIEW", limit: 1 }),
      ]);
      if (cancelled) return;
      if (h.status === "fulfilled") {
        setHealth(h.value);
        setOffline(false);
      } else {
        setOffline(true);
      }
      if (q.status === "fulfilled") setReviewCount(q.value.total);
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const id = window.setInterval(bump, 30_000);
    window.addEventListener(REFRESH_EVENT, bump);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(REFRESH_EVENT, bump);
    };
  }, []);

  const view = describeHealth(health, offline);
  const tone = TONES[view.tone];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="ReturnGuard AI home">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-strong text-bg shadow-[0_6px_20px_-6px] shadow-brand-strong/80">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <span className="hidden text-[15px] font-semibold tracking-tight text-ink sm:block">
            ReturnGuard <span className="text-brand">AI</span>
          </span>
          <span className="hidden rounded-md border border-line-strong px-1.5 py-0.5 font-mono text-[10px] text-ink-faint md:block">
            v1.0
          </span>
        </Link>

        <nav aria-label="Primary" className="mx-auto flex items-center gap-1 overflow-x-auto">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "relative flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition",
                  active ? "bg-surface-3 text-ink" : "text-ink-dim hover:bg-white/5 hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="hidden md:inline">{label}</span>
                <span className="md:hidden">{label.split(" ")[0]}</span>
                {href === "/queue" && reviewCount !== null && reviewCount > 0 && (
                  <span
                    className="grid min-w-5 place-items-center rounded-full bg-warn px-1.5 text-[11px] font-semibold leading-5 text-bg"
                    aria-label={`${reviewCount} claims need review`}
                  >
                    {reviewCount > 99 ? "99+" : reviewCount}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-brand" aria-hidden />
                )}
              </Link>
            );
          })}
        </nav>

        <div
          title={view.detail}
          className={clsx(
            "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
            tone.bg,
            tone.border,
            tone.text,
          )}
        >
          <span className="relative flex size-2">
            {view.tone === "ok" && (
              <span className={clsx("absolute inline-flex size-full animate-ping rounded-full opacity-60", tone.dot)} />
            )}
            <span className={clsx("relative inline-flex size-2 rounded-full", tone.dot)} />
          </span>
          <span className="hidden sm:inline">{view.label}</span>
          <span className="sr-only sm:hidden">{view.label}</span>
        </div>
      </div>
    </header>
  );
}
