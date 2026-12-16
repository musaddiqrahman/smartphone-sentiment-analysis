import type {
  AnalysisSummary, AspectRow, CompareResult, Emerging, Filters, Health, Heatmap, ModelInfo, Overview,
  PredictResult, Preview, ProductRow, ReviewPage, ReviewQuery, Trend, Words,
} from "./types";
import { filtersToParams } from "../lib/utils";

const BASE = "/api";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readableDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => (d && typeof d === "object" && "msg" in d ? String((d as { msg: unknown }).msg) : ""))
      .filter(Boolean)
      .join("; ") || fallback;
  }
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "Cannot reach the server. Is the FastAPI backend running on port 8000?");
  }
  if (!response.ok) {
    let detail = response.statusText || "Request failed";
    try {
      detail = readableDetail((await response.json()).detail, detail);
    } catch {
      /* body was not JSON */
    }
    throw new ApiError(response.status, detail);
  }
  return (await response.json()) as T;
}

const get = <T,>(path: string, signal?: AbortSignal) => request<T>(path, { signal });

export const api = {
  health: (signal?: AbortSignal) => get<Health>("/health", signal),
  model: (signal?: AbortSignal) => get<ModelInfo>("/model", signal),

  predict: (text: string, signal?: AbortSignal) =>
    request<PredictResult>("/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal,
    }),

  preview: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Preview>("/analyses/preview", { method: "POST", body });
  },

  createAnalysis: (file: File, columns: { review: string; product: string; date: string }) => {
    const body = new FormData();
    body.append("file", file);
    body.append("review_column", columns.review);
    if (columns.product) body.append("product_column", columns.product);
    if (columns.date) body.append("date_column", columns.date);
    return request<AnalysisSummary>("/analyses", { method: "POST", body });
  },

  analysis: (id: string, signal?: AbortSignal) => get<AnalysisSummary>(`/analyses/${id}`, signal),
  deleteAnalysis: (id: string) => request<{ deleted: string }>(`/analyses/${id}`, { method: "DELETE" }),

  overview: (id: string, f: Filters, signal?: AbortSignal) => get<Overview>(`/analyses/${id}/overview${filtersToParams(f)}`, signal),
  trend: (id: string, f: Filters, signal?: AbortSignal) => get<Trend>(`/analyses/${id}/trend${filtersToParams(f)}`, signal),
  products: (id: string, f: Filters, minReviews: number, signal?: AbortSignal) =>
    get<{ products: ProductRow[] }>(`/analyses/${id}/products${filtersToParams(f, { min_reviews: minReviews })}`, signal),
  compare: (id: string, f: Filters, products: string[], signal?: AbortSignal) =>
    get<CompareResult>(`/analyses/${id}/compare${filtersToParams(f, { product_names: products })}`, signal),
  aspects: (id: string, f: Filters, signal?: AbortSignal) =>
    get<{ aspects: AspectRow[] }>(`/analyses/${id}/aspects${filtersToParams(f)}`, signal),
  heatmap: (id: string, f: Filters, signal?: AbortSignal) => get<Heatmap>(`/analyses/${id}/heatmap${filtersToParams(f)}`, signal),
  words: (id: string, f: Filters, focus: string, signal?: AbortSignal) =>
    get<Words>(`/analyses/${id}/words${filtersToParams(f, { focus })}`, signal),
  emerging: (id: string, f: Filters, signal?: AbortSignal) => get<Emerging>(`/analyses/${id}/emerging${filtersToParams(f)}`, signal),
  reviews: (id: string, f: Filters, q: ReviewQuery, signal?: AbortSignal) =>
    get<ReviewPage>(
      `/analyses/${id}/reviews${filtersToParams(f, {
        page: q.page, page_size: q.pageSize, sort: q.sort, q: q.q, aspect: q.aspect,
        queue: q.queue, mask_pii: q.maskPii,
      })}`,
      signal,
    ),

  exportUrl: (id: string, f: Filters, maskPii: boolean) => `${BASE}/analyses/${id}/export${filtersToParams(f, { mask_pii: maskPii })}`,
};
