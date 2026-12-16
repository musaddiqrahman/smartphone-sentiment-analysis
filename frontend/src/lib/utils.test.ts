import { describe, expect, it } from "vitest";
import { defaultFilters, filtersToParams, fmtNet, hasActiveFilters, truncate } from "./utils";

describe("filtersToParams", () => {
  it("returns an empty string when nothing is selected", () => {
    expect(filtersToParams(defaultFilters)).toBe("");
  });

  it("repeats product and sentiment keys and keeps commas in names safe", () => {
    const query = filtersToParams({
      products: ["Nova X2", "Pixel, Pro"],
      sentiments: ["Negative"],
      dateFrom: "2026-01-01",
      dateTo: "",
    });
    const params = new URLSearchParams(query);
    expect(params.getAll("product")).toEqual(["Nova X2", "Pixel, Pro"]);
    expect(params.getAll("sentiment")).toEqual(["Negative"]);
    expect(params.get("date_from")).toBe("2026-01-01");
    expect(params.has("date_to")).toBe(false);
  });

  it("adds extra parameters and skips empty ones", () => {
    const query = filtersToParams(defaultFilters, { page: 2, q: "", queue: true });
    expect(query).toBe("?page=2&queue=true");
  });
});

describe("helpers", () => {
  it("detects active filters", () => {
    expect(hasActiveFilters(defaultFilters)).toBe(false);
    expect(hasActiveFilters({ ...defaultFilters, dateTo: "2026-02-01" })).toBe(true);
  });

  it("formats net scores with a sign", () => {
    expect(fmtNet(12.34)).toBe("+12.3");
    expect(fmtNet(-5)).toBe("-5.0");
    expect(fmtNet(0)).toBe("0.0");
  });

  it("truncates long text", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("a very long sentence", 10)).toHaveLength(10);
  });
});
