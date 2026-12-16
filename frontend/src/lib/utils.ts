import type { Filters } from "../api/types";

export const defaultFilters: Filters = { products: [], sentiments: [], dateFrom: "", dateTo: "" };

export function hasActiveFilters(f: Filters): boolean {
  return f.products.length > 0 || f.sentiments.length > 0 || f.dateFrom !== "" || f.dateTo !== "";
}

/** Query string shared by every analytics endpoint. */
export function filtersToParams(f: Filters, extra: Record<string, string | number | boolean | string[] | undefined> = {}): string {
  const params = new URLSearchParams();
  f.products.forEach((p) => params.append("product", p));
  f.sentiments.forEach((s) => params.append("sentiment", s));
  if (f.dateFrom) params.set("date_from", f.dateFrom);
  if (f.dateTo) params.set("date_to", f.dateTo);
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const fmtInt = (n: number): string => n.toLocaleString("en-US");
export const fmtPct = (n: number, digits = 1): string => `${n.toFixed(digits)}%`;
export const fmtNet = (n: number): string => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
