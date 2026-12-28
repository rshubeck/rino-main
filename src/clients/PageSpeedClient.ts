import axios from 'axios';
import { LabMetrics, PageSpeedConfig, Strategy } from '../types';

interface LighthouseAudit {
  score: number | null;
  numericValue?: number;
  displayValue?: string;
  title?: string;
  description?: string;
  details?: { items?: unknown[] };
}

export interface PageSpeedResult {
  lighthouseResult: {
    finalUrl?: string;
    finalDisplayedUrl?: string;
    runtimeError?: { code?: string; message?: string };
    categories: {
      performance?: { score: number | null };
      accessibility?: { score: number | null };
    };
    audits: Record<string, LighthouseAudit | undefined>;
  };
}

export interface PageSpeedInsight {
  id: string;
  title: string;
  description: string;
  displayValue: string;
}

/**
 * Lighthouse 13 "insight" audits worth acting on. They replaced the older audits
 * such as render-blocking-resources and uses-optimized-images.
 * https://developer.chrome.com/blog/lighthouse-13-0
 */
const INSIGHT_AUDITS = [
  'document-latency-insight',
  'render-blocking-insight',
  'image-delivery-insight',
  'lcp-discovery-insight',
  'cls-culprits-insight',
  'cache-insight',
  'font-display-insight',
  'dom-size-insight',
  'third-parties-insight',
  'legacy-javascript-insight',
  'duplicated-javascript-insight',
];

export class PageSpeedClient {
  private apiKey: string;
  private baseUrl = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

  constructor(config: PageSpeedConfig) {
    this.apiKey = config.apiKey;
  }

  /**
   * Analyze a URL using Google PageSpeed Insights API
   */
  async analyze(url: string, strategy: Strategy = 'mobile'): Promise<PageSpeedResult> {
    let result: PageSpeedResult;
    try {
      const response = await axios.get<PageSpeedResult>(this.baseUrl, {
        params: {
          url,
          key: this.apiKey,
          strategy,
          category: ['performance', 'accessibility'],
        },
        // The API expects category=a&category=b. Axios would send category[]=a.
        paramsSerializer: { indexes: null },
        timeout: 120000,
      });
      result = response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        // No cause: the Axios error holds the API key, which would end up in logs.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(`PageSpeed API error: ${error.response?.data?.error?.message || error.message}`);
      }
      throw error;
    }

    const runtimeError = result.lighthouseResult?.runtimeError;
    if (runtimeError?.code && runtimeError.code !== 'NO_ERROR') {
      throw new Error(`PageSpeed could not load ${url}: ${runtimeError.message || runtimeError.code}`);
    }
    return result;
  }

  /**
   * Lighthouse performance score on a 0-100 scale
   */
  extractPerformanceScore(result: PageSpeedResult): number {
    const score = result.lighthouseResult.categories.performance?.score;
    if (score === null || score === undefined) {
      throw new Error('PageSpeed returned no performance score for this page. Try again in a few minutes.');
    }
    return Math.round(score * 100);
  }

  extractAccessibilityScore(result: PageSpeedResult): number | null {
    const score = result.lighthouseResult.categories.accessibility?.score;
    return score === null || score === undefined ? null : Math.round(score * 100);
  }

  /**
   * Get lab metrics. A metric Lighthouse did not report is null, never 0,
   * because 0 would read as a perfect result.
   */
  extractLabMetrics(result: PageSpeedResult): LabMetrics {
    return {
      firstContentfulPaint: this.numericValue(result, 'first-contentful-paint'),
      largestContentfulPaint: this.numericValue(result, 'largest-contentful-paint'),
      cumulativeLayoutShift: this.numericValue(result, 'cumulative-layout-shift'),
      totalBlockingTime: this.numericValue(result, 'total-blocking-time'),
      timeToInteractive: this.numericValue(result, 'interactive'),
      speedIndex: this.numericValue(result, 'speed-index'),
    };
  }

  extractPageWeight(result: PageSpeedResult): { pageSize: number | null; requestCount: number | null } {
    const requests = result.lighthouseResult.audits['network-requests']?.details?.items;
    return {
      pageSize: this.numericValue(result, 'total-byte-weight'),
      requestCount: requests ? requests.length : null,
    };
  }

  /** The address the page ended up at after redirects. */
  extractFinalUrl(result: PageSpeedResult): string | undefined {
    return result.lighthouseResult.finalDisplayedUrl || result.lighthouseResult.finalUrl;
  }

  /**
   * Get the Lighthouse insights this page fails
   */
  extractInsights(result: PageSpeedResult): PageSpeedInsight[] {
    const insights: PageSpeedInsight[] = [];
    for (const id of INSIGHT_AUDITS) {
      const audit = result.lighthouseResult.audits[id];
      if (audit && audit.score !== null && audit.score < 0.9) {
        insights.push({
          id,
          title: stripMarkdown(audit.title || id),
          description: stripMarkdown(audit.description || ''),
          displayValue: audit.displayValue || '',
        });
      }
    }
    return insights;
  }

  private numericValue(result: PageSpeedResult, auditId: string): number | null {
    return result.lighthouseResult.audits[auditId]?.numericValue ?? null;
  }
}

/** Lighthouse text has Markdown links and code marks that read badly in a terminal. */
function stripMarkdown(text: string): string {
  return text
    .replace(/\s*\[Learn (?:more|how)[^\]]*\]\([^)]*\)\.?/gi, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .trim();
}
