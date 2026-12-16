import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { AnalysisSummary, Filters } from "../api/types";
import { defaultFilters } from "./utils";

interface AnalysisContextValue {
  analysis: AnalysisSummary | null;
  restoring: boolean;
  filters: Filters;
  setFilters: (next: Filters) => void;
  setAnalysis: (next: AnalysisSummary | null) => void;
  clearAnalysis: () => void;
}

const AnalysisContext = createContext<AnalysisContextValue | null>(null);
const STORAGE_KEY = "smartinsight.analysis";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be blocked; the app still works */
  }
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const [analysis, setAnalysisState] = useState<AnalysisSummary | null>(null);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [restoring, setRestoring] = useState<boolean>(() => readStored() !== null);

  // Reopen the last analysis after a page refresh (if the server still has it).
  useEffect(() => {
    const id = readStored();
    if (!id) return;
    const controller = new AbortController();
    api
      .analysis(id, controller.signal)
      .then((found) => setAnalysisState(found))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        writeStored(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRestoring(false);
      });
    return () => controller.abort();
  }, []);

  const setAnalysis = useCallback((next: AnalysisSummary | null) => {
    setAnalysisState(next);
    setFilters(defaultFilters);
    writeStored(next ? next.id : null);
  }, []);

  const clearAnalysis = useCallback(() => {
    const current = analysis;
    setAnalysis(null);
    if (current) void api.deleteAnalysis(current.id).catch(() => undefined);
  }, [analysis, setAnalysis]);

  const value = useMemo(
    () => ({ analysis, restoring, filters, setFilters, setAnalysis, clearAnalysis }),
    [analysis, restoring, filters, setAnalysis, clearAnalysis],
  );
  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): AnalysisContextValue {
  const ctx = useContext(AnalysisContext);
  if (!ctx) throw new Error("useAnalysis must be used inside AnalysisProvider");
  return ctx;
}
