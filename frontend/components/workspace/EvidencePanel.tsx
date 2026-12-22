"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, ImageIcon, Maximize2, PackageSearch, Play, UploadCloud, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Card, CardHeader, Mono } from "@/components/ui";
import { bytesToSize } from "@/lib/format";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];

export interface EvidenceForm {
  orderId: string;
  reason: string;
  receipt: File | null;
  photo: File | null;
}

export function EvidencePanel({
  form,
  onChange,
  onSubmit,
  busy,
  presetLabel,
  onClearPreset,
}: {
  form: EvidenceForm;
  onChange: (next: EvidenceForm) => void;
  onSubmit: () => void;
  busy: boolean;
  presetLabel: string | null;
  onClearPreset: () => void;
}) {
  const orderId = useId();
  const reasonId = useId();
  const [lightbox, setLightbox] = useState<string | null>(null);

  const canSubmit = form.orderId.trim().length > 0 && form.reason.trim().length > 0 && !busy;

  const set = <K extends keyof EvidenceForm>(key: K, value: EvidenceForm[K]) => {
    if (presetLabel && (key === "orderId" || key === "reason")) onClearPreset();
    onChange({ ...form, [key]: value });
  };

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={PackageSearch}
        title="Evidence & submission"
        subtitle={presetLabel ? `Demo scenario: ${presetLabel}` : "Order details plus receipt and photo"}
      />
      <form
        className="flex flex-1 flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <div>
          <label htmlFor={orderId} className="mb-1.5 block text-xs font-medium text-ink-dim">
            Order ID
          </label>
          <input
            id={orderId}
            value={form.orderId}
            onChange={(e) => set("orderId", e.target.value)}
            placeholder="ORD-1001"
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-xl border border-line-strong bg-surface-2 px-3 font-mono text-sm text-ink placeholder:text-ink-faint transition focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </div>

        <div>
          <label htmlFor={reasonId} className="mb-1.5 block text-xs font-medium text-ink-dim">
            What went wrong?
          </label>
          <textarea
            id={reasonId}
            value={form.reason}
            onChange={(e) => set("reason", e.target.value)}
            rows={4}
            placeholder="Describe the defect or reason for the return…"
            className="w-full resize-y rounded-xl border border-line-strong bg-surface-2 px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-faint transition focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </div>

        <FileDrop
          label="Receipt"
          hint="PDF or image, up to 10 MB"
          icon={FileText}
          accept={RECEIPT_TYPES}
          file={form.receipt}
          onFile={(f) => set("receipt", f)}
          onZoom={setLightbox}
        />
        <FileDrop
          label="Damage photo"
          hint="PNG, JPG or WebP, up to 10 MB"
          icon={ImageIcon}
          accept={PHOTO_TYPES}
          file={form.photo}
          onFile={(f) => set("photo", f)}
          onZoom={setLightbox}
        />

        <div className="mt-auto pt-1">
          <Button type="submit" variant="primary" className="w-full" icon={Play} loading={busy} disabled={!canSubmit}>
            {busy ? "Verifying…" : "Verify claim"}
          </Button>
          <p className="mt-2 text-center text-xs text-ink-faint">
            The AI extracts evidence. Plain rules make the decision.
          </p>
        </div>
      </form>

      <AnimatePresence>
        {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
      </AnimatePresence>
    </Card>
  );
}

function FileDrop({
  label,
  hint,
  icon: Icon,
  accept,
  file,
  onFile,
  onZoom,
}: {
  label: string;
  hint: string;
  icon: typeof FileText;
  accept: string[];
  file: File | null;
  onFile: (file: File | null) => void;
  onZoom: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Data URLs (not blob URLs) so previews survive Next.js hiding/showing this route.
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const previewUrl = file && preview?.file === file ? preview.url : null;

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    let cancelled = false;
    const reader = new FileReader();
    reader.onload = () => {
      if (!cancelled && typeof reader.result === "string") setPreview({ file, url: reader.result });
    };
    reader.readAsDataURL(file);
    return () => {
      cancelled = true;
      reader.abort();
    };
  }, [file]);

  const accept_ = (incoming: File | undefined) => {
    if (!incoming) return;
    if (!accept.includes(incoming.type)) {
      setError("Unsupported file type.");
      return;
    }
    if (incoming.size > MAX_FILE_BYTES) {
      setError(`File is too large (${bytesToSize(incoming.size)}). Max 10 MB.`);
      return;
    }
    setError(null);
    onFile(incoming);
  };

  return (
    <div>
      <span className="mb-1.5 block text-xs font-medium text-ink-dim">{label}</span>
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-line-strong bg-surface-2 p-2.5">
          {previewUrl ? (
            <button
              type="button"
              onClick={() => onZoom(previewUrl)}
              className="group relative size-14 shrink-0 overflow-hidden rounded-lg border border-line-strong"
              aria-label={`Zoom ${label} preview`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={previewUrl} alt={`${label} preview`} className="size-full object-cover" />
              <span className="absolute inset-0 grid place-items-center bg-bg/60 opacity-0 transition group-hover:opacity-100">
                <Maximize2 className="size-4 text-ink" aria-hidden />
              </span>
            </button>
          ) : (
            <span className="grid size-14 shrink-0 place-items-center rounded-lg border border-line-strong bg-surface-3 text-brand">
              <Icon className="size-6" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{file.name}</p>
            <Mono className="mt-1">{bytesToSize(file.size)}</Mono>
          </div>
          <button
            type="button"
            onClick={() => {
              onFile(null);
              setError(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            aria-label={`Remove ${label}`}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-dim transition hover:bg-white/5 hover:text-bad"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            accept_(e.dataTransfer.files[0]);
          }}
          className={clsx(
            "flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition",
            dragging
              ? "border-brand bg-brand/10"
              : "border-line-strong bg-surface-2/50 hover:border-brand/50 hover:bg-surface-2",
          )}
        >
          <UploadCloud className={clsx("size-6", dragging ? "text-brand" : "text-ink-faint")} aria-hidden />
          <span className="text-sm text-ink">
            <span className="font-medium text-brand">Click to upload</span> or drag and drop
          </span>
          <span className="text-xs text-ink-faint">{hint}</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept.join(",")}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => accept_(e.target.files?.[0])}
      />
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[90] grid cursor-zoom-out place-items-center bg-bg/90 p-6 backdrop-blur-md"
    >
      <motion.div
        initial={{ scale: 0.94 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.94 }}
        className="relative max-h-full max-w-4xl"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
        <img src={src} alt="Full-size evidence preview" className="max-h-[85vh] rounded-xl border border-line-strong object-contain" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="absolute -right-3 -top-3 grid size-9 place-items-center rounded-full border border-line-strong bg-surface-2 text-ink transition hover:bg-surface-3"
        >
          <X className="size-4" aria-hidden />
        </button>
      </motion.div>
    </motion.div>
  );
}
