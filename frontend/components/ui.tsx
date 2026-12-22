"use client";

import clsx from "clsx";
import { AlertTriangle, Inbox, LoaderCircle, RefreshCw, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { STATUS_META, TONES, type Tone } from "@/lib/theme";
import type { ClaimStatus } from "@/lib/types";

export function Card({
  className,
  children,
  tone,
}: {
  className?: string;
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <section
      className={clsx(
        "rounded-2xl border bg-surface/80 backdrop-blur-sm",
        tone ? [TONES[tone].border, TONES[tone].glow] : "border-line",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  icon: Icon,
  title,
  subtitle,
  right,
}: {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-surface-2 text-brand">
            <Icon className="size-[18px]" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight text-ink">{title}</h2>
          {subtitle && <p className="truncate text-xs text-ink-dim">{subtitle}</p>}
        </div>
      </div>
      {right}
    </header>
  );
}

export function Badge({
  tone = "neutral",
  children,
  className,
  dot,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  const t = TONES[tone];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        t.bg,
        t.border,
        t.text,
        className,
      )}
    >
      {dot && <span className={clsx("size-1.5 rounded-full", t.dot)} aria-hidden />}
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: ClaimStatus }) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

/** Monospace chip for hashes, ids, latencies. */
export function Mono({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={clsx(
        "inline-flex items-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-ink-dim",
        className,
      )}
    >
      {children}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "ok" | "bad";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-strong text-white hover:bg-brand shadow-[0_8px_24px_-10px] shadow-brand-strong/70 disabled:shadow-none",
  secondary:
    "border border-line-strong bg-surface-2 text-ink hover:border-brand/50 hover:bg-surface-3",
  ghost: "text-ink-dim hover:bg-white/5 hover:text-ink",
  ok: "bg-ok text-bg hover:brightness-110",
  bad: "bg-bad text-bg hover:brightness-110",
};

export function Button({
  variant = "secondary",
  loading,
  icon: Icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex h-10 select-none items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition",
        "active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
        BUTTON_STYLES[variant],
        className,
      )}
    >
      {loading ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
      ) : (
        Icon && <Icon className="size-4" aria-hidden />
      )}
      {children}
    </button>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton rounded-lg", className)} aria-hidden />;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl border border-line-strong bg-surface-2 text-ink-faint">
        <Icon className="size-6" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        {body && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-dim">{body}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={clsx(
        "flex items-start gap-3 rounded-xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" aria-hidden />
      <p className="min-w-0 flex-1 text-ink">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-bad/30 px-2.5 py-1 text-xs font-medium text-bad transition hover:bg-bad/10"
        >
          <RefreshCw className="size-3.5" aria-hidden />
          Retry
        </button>
      )}
    </div>
  );
}

export function PageTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-ink-dim">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}
