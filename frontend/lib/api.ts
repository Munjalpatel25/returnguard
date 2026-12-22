import type {
  ClaimDetail,
  ClaimList,
  ClaimStatus,
  ClaimSubmitResponse,
  EvalReport,
  FinalDecision,
  Health,
  Preset,
} from "./types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

/** Window event other components dispatch/listen to refresh header counters. */
export const REFRESH_EVENT = "rg:refresh";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function describeDetail(detail: unknown): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) =>
        d && typeof d === "object" && "msg" in d ? String((d as { msg: unknown }).msg) : null,
      )
      .filter((m): m is string => Boolean(m));
    return msgs.length ? msgs.join("; ") : null;
  }
  return null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { cache: "no-store", ...init });
  } catch {
    throw new ApiError(`Cannot reach the ReturnGuard API at ${API_BASE}.`, 0);
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      message = describeDetail(body.detail) ?? message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, res.status);
  }
  return (await res.json()) as T;
}

export interface ManualClaimInput {
  orderId: string;
  customerReason: string;
  receipt?: File | null;
  photo?: File | null;
}

export const api = {
  health: () => request<Health>("/api/v1/health"),

  presets: async () => (await request<{ presets: Preset[] }>("/api/v1/presets")).presets,

  evals: () => request<EvalReport>("/api/v1/evals"),

  listClaims: (opts: { status?: ClaimStatus | null; limit?: number; offset?: number } = {}) => {
    const q = new URLSearchParams();
    if (opts.status) q.set("status", opts.status);
    q.set("limit", String(opts.limit ?? 20));
    q.set("offset", String(opts.offset ?? 0));
    return request<ClaimList>(`/api/v1/claims?${q.toString()}`);
  },

  getClaim: (id: string) => request<ClaimDetail>(`/api/v1/claims/${encodeURIComponent(id)}`),

  submitPreset: (presetId: string) =>
    request<ClaimSubmitResponse>("/api/v1/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preset_id: presetId }),
    }),

  submitManual: (input: ManualClaimInput) => {
    const form = new FormData();
    form.set("order_id", input.orderId.trim());
    form.set("customer_reason", input.customerReason.trim());
    if (input.receipt) form.set("receipt_file", input.receipt);
    if (input.photo) form.set("damage_photo", input.photo);
    // Let the browser set the multipart boundary header.
    return request<ClaimSubmitResponse>("/api/v1/claims", { method: "POST", body: form });
  },

  reviewClaim: (id: string, decision: FinalDecision, reviewerNote: string) =>
    request<ClaimDetail>(`/api/v1/claims/${encodeURIComponent(id)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, reviewer_note: reviewerNote.trim() }),
    }),

  /** Absolute URL for the SSE stream returned by POST /claims. */
  streamUrl: (streamPath: string) =>
    streamPath.startsWith("http") ? streamPath : `${API_BASE}${streamPath}`,
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong.";
}

export function notifyRefresh() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
}
