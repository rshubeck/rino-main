/** Shown in every report so the 0-100 score is never mistaken for Google's. */
export const SCORE_NOTICE =
  "The 0-100 score is this tool's own estimate. It is not Google's Quality Score, which is a 1-10 rating Google assigns to each keyword.";

export interface LandingPageAnalysis {
  url: string;
  timestamp: Date;
  strategy: Strategy;
  scoreNotice: string;
  overallScore: number;
  performanceScore: number;
  contentScore: number;
  technicalScore: number;
  mobileScore: number;
  recommendations: Recommendation[];
  metrics: PageMetrics;
  keywordUsage: KeywordUsage[];
  /** Google's own keyword data. Never used in the scores above. */
  googleAdsQualityScore?: QualityScoreData;
  /** Problems that left part of the report out. */
  warnings: string[];
}

export type Strategy = 'mobile' | 'desktop';

export interface Recommendation {
  category: 'performance' | 'content' | 'technical' | 'mobile' | 'ads';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  impact: number; // 1-10
  howToFix: string;
}

/** Lab metrics are null when Lighthouse did not report them. */
export interface LabMetrics {
  firstContentfulPaint: number | null;
  largestContentfulPaint: number | null;
  timeToInteractive: number | null;
  cumulativeLayoutShift: number | null;
  totalBlockingTime: number | null;
  speedIndex: number | null;
}

export interface PageMetrics extends LabMetrics {
  /** Lighthouse mobile performance score, 0-100. */
  mobileScore: number;
  /** Lighthouse desktop performance score, or null if desktop was not analyzed. */
  desktopScore: number | null;
  /** Lighthouse accessibility score, 0-100. Reported only, not scored. */
  accessibilityScore: number | null;
  /** Total transfer size in bytes. */
  pageSize: number | null;
  requestCount: number | null;
  hasHttps: boolean;
  contentQuality: ContentMetrics;
}

export interface ContentMetrics {
  headingStructure: boolean;
  hasH1: boolean;
  h1Count: number;
  /** Share of the page's words taken up by the requested keywords, in percent. */
  keywordDensity: number;
  wordCount: number;
  hasImages: boolean;
  imagesWithAlt: number;
  totalImages: number;
  hasForm: boolean;
  hasCTA: boolean;
  /** Distinct calls to action. The same link repeated on a page counts once. */
  ctaCount: number;
  internalLinks: number;
  externalLinks: number;
  readabilityScore: number;
  hasMobileViewport: boolean;
}

export interface KeywordUsage {
  keyword: string;
  count: number;
  inH1: boolean;
  inTitle: boolean;
}

export interface ContentAnalysis {
  metrics: ContentMetrics;
  keywordUsage: KeywordUsage[];
}

/** Google's Quality Score data for the keywords that lead to one landing page. */
export interface QualityScoreData {
  /** Average of Google's 1-10 keyword scores, weighted by impressions. */
  qualityScore?: number;
  /** The three components below are the most common rating, weighted by impressions. */
  expectedCTR: string;
  adRelevance: string;
  landingPageExperience: string;
  keywords: KeywordQuality[];
  historicalData: HistoricalQualityScore[];
}

export interface KeywordQuality {
  keyword: string;
  campaign: string;
  adGroup: string;
  qualityScore?: number;
  expectedCTR: string;
  adRelevance: string;
  landingPageExperience: string;
  clicks: number;
  impressions: number;
}

export interface HistoricalQualityScore {
  date: string;
  qualityScore?: number;
  clicks: number;
  impressions: number;
  /** Fraction, so 0.05 is 5%. */
  ctr: number;
}

export interface CampaignMetrics {
  currencyCode: string;
  clicks: number;
  impressions: number;
  /** Percent. */
  ctr: number;
  avgCpc: number;
  cost: number;
  conversions: number;
  /** Percent. */
  conversionRate: number;
  campaigns: string[];
}

export interface GoogleAdsConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  customerId: string;
  /** Manager account ID, if the customer is accessed through one. */
  loginCustomerId?: string;
}

export interface PageSpeedConfig {
  apiKey: string;
}

export interface AnalyzerOptions {
  url: string;
  strategy?: Strategy;
  checkGoogleAds?: boolean;
  keywords?: string[];
}

export interface ComparisonResult {
  yours: LandingPageAnalysis;
  competitor: LandingPageAnalysis;
  gap: number;
  advantages: string[];
  improvements: string[];
}
