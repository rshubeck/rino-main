export interface LandingPageAnalysis {
  url: string;
  timestamp: Date;
  overallScore: number;
  performanceScore: number;
  contentScore: number;
  technicalScore: number;
  mobileScore: number;
  recommendations: Recommendation[];
  metrics: PageMetrics;
  googleAdsQualityScore?: QualityScoreData;
}

export interface Recommendation {
  category: 'performance' | 'content' | 'technical' | 'mobile' | 'ads';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  impact: number; // 1-10
  howToFix: string;
}

export interface PageMetrics {
  loadTime: number;
  firstContentfulPaint: number;
  largestContentfulPaint: number;
  timeToInteractive: number;
  cumulativeLayoutShift: number;
  totalBlockingTime: number;
  speedIndex: number;
  mobileScore: number;
  desktopScore: number;
  pageSize: number;
  requestCount: number;
  hasHttps: boolean;
  hasMobileViewport: boolean;
  contentQuality: ContentMetrics;
}

export interface ContentMetrics {
  headingStructure: boolean;
  hasH1: boolean;
  h1Count: number;
  keywordDensity: number;
  wordCount: number;
  hasImages: boolean;
  imagesWithAlt: number;
  totalImages: number;
  hasForm: boolean;
  hasCTA: boolean;
  ctaCount: number;
  internalLinks: number;
  externalLinks: number;
  readabilityScore: number;
}

export interface QualityScoreData {
  qualityScore?: number; // 1-10 (if available from API)
  expectedCTR?: string;
  adRelevance?: string;
  landingPageExperience?: string;
  historicalData?: HistoricalQualityScore[];
}

export interface HistoricalQualityScore {
  date: string;
  qualityScore: number;
  clicks: number;
  impressions: number;
  ctr: number;
}

export interface GoogleAdsConfig {
  developerToken: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  customerId: string;
}

export interface PageSpeedConfig {
  apiKey: string;
}

export interface AnalyzerOptions {
  url: string;
  strategy?: 'mobile' | 'desktop';
  checkGoogleAds?: boolean;
  keywords?: string[];
  competitor?: string;
}

export interface CompetitorAnalysis {
  url: string;
  score: number;
  metrics: PageMetrics;
  gap: number;
}
