// Shapes of the JSON returned by the FastAPI backend (see backend/app/api.py).

export type Sentiment = "Positive" | "Neutral" | "Negative";
export const SENTIMENTS: Sentiment[] = ["Positive", "Neutral", "Negative"];
export type Counts = Record<Sentiment, number>;

export interface Filters {
  products: string[];
  sentiments: Sentiment[];
  dateFrom: string;
  dateTo: string;
}

export interface AnalysisMeta {
  name: string;
  rows_uploaded: number;
  rows_analyzed: number;
  review_column: string;
  product_column: string | null;
  date_column: string | null;
  has_product: boolean;
  has_date: boolean;
  aspect_mentions: number;
  model_is_demo: boolean;
  warnings: string[];
}

export interface FilterOptions {
  products: { name: string; count: number }[];
  date_min: string | null;
  date_max: string | null;
}

export interface AnalysisSummary {
  id: string;
  name: string;
  created_at: string;
  meta: AnalysisMeta;
  filters: FilterOptions;
  aspects: string[];
}

export interface Preview {
  filename: string;
  row_count: number;
  columns: string[];
  rows: Record<string, string | number | null>[];
  suggested: { review: string | null; product: string | null; date: string | null };
}

export interface Insight {
  kind: "mood" | "confidence" | "issue" | "product" | "alert";
  title: string;
  text: string;
}

export interface Overview {
  total: number;
  counts: Counts;
  percent: Counts;
  net: number;
  avg_confidence: number;
  low_confidence_count: number;
  low_confidence_share: number;
  low_confidence_threshold: number;
  confidence_curves: ({ x: number } & Counts)[];
  date_range: { min: string; max: string } | null;
  insights: Insight[];
}

export interface TrendPoint {
  date: string;
  total: number;
  Positive: number;
  Neutral: number;
  Negative: number;
  pos_pct: number | null;
  neu_pct: number | null;
  neg_pct: number | null;
  net: number | null;
}

export interface Trend {
  available: boolean;
  granularity: string | null;
  points: TrendPoint[];
}

export interface ProductRow {
  product: string;
  total: number;
  counts: Counts;
  pos: number;
  neu: number;
  neg: number;
  net: number;
  avg_confidence: number;
  top_complaint: { aspect: string; mentions: number } | null;
  top_praise: { aspect: string; mentions: number } | null;
}

export interface AspectScore {
  mentions: number;
  positive: number;
  negative: number;
  net: number;
  score: number;
}

export interface CompareResult {
  aspects: string[];
  series: { product: string; scores: Record<string, AspectScore> }[];
  edges: { aspect: string; a_net: number; b_net: number; diff: number }[];
  min_mentions: number;
}

export interface Quote {
  text: string;
  product: string | null;
  confidence: number;
}

export interface AspectRow {
  aspect: string;
  mentions: number;
  positive: number;
  neutral: number;
  negative: number;
  net: number;
  negative_rate: number;
  review_share: number;
  recoverable_points: number;
  quotes?: { negative: Quote[]; positive: Quote[] };
}

export interface Heatmap {
  products: string[];
  aspects: string[];
  negative: number[][];
  totals: number[][];
  negative_rate: number[][];
}

export interface WordCount {
  word: string;
  count: number;
}

export interface Words {
  unigrams: WordCount[];
  bigrams: WordCount[];
  documents: number;
}

export interface EmergingRow {
  recent: number;
  previous: number;
  recent_rate: number;
  previous_rate: number;
  change_points: number;
  status: "rising" | "falling" | "stable";
}

export interface Emerging {
  available: boolean;
  reason?: string;
  windows?: {
    days: number;
    recent: { from: string; to: string; reviews: number };
    previous: { from: string; to: string; reviews: number };
  };
  negative_share?: { recent: number; previous: number; change_points: number };
  alerts: { level: "warning" | "good"; title: string; text: string }[];
  aspects: (EmergingRow & { aspect: string })[];
  product_aspects: (EmergingRow & { aspect: string; product: string })[];
}

export interface ReviewRow {
  id: number;
  review: string;
  product: string | null;
  date: string | null;
  sentiment: Sentiment;
  confidence: number;
  probabilities: Counts;
  aspects: string[];
}

export interface ReviewPage {
  total: number;
  page: number;
  page_size: number;
  rows: ReviewRow[];
}

export interface ReviewQuery {
  page: number;
  pageSize: number;
  sort: string;
  q: string;
  aspect: string;
  queue: boolean;
  maskPii: boolean;
}

export interface PredictResult {
  sentiment: Sentiment;
  confidence: number;
  probabilities: Counts;
  aspects: string[];
  clauses: { text: string; aspects: string[]; sentiment: Sentiment; confidence: number }[];
  explanation: { word: string; impact: number }[];
  is_demo_model: boolean;
  note: string | null;
}

export interface ModelInfo {
  algorithm: string;
  vectorizer: string;
  classes: Sentiment[];
  vocabulary_size: number;
  is_demo: boolean;
  source: string;
  metrics: {
    accuracy: number;
    macro_f1: number;
    test_reviews: number;
    report: { sentiment: Sentiment; precision: number; recall: number; f1: number; support: number }[];
  };
  top_terms: Record<string, { word: string; weight: number }[]>;
  limitation: string;
}

export interface Health {
  status: string;
  model_loaded: boolean;
  model_is_demo: boolean;
}
