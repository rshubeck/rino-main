import axios from 'axios';
import { PageSpeedConfig } from '../types';

export interface PageSpeedResult {
  lighthouseResult: {
    finalUrl: string;
    categories: {
      performance: { score: number };
      accessibility: { score: number };
      'best-practices': { score: number };
      seo: { score: number };
    };
    audits: {
      [key: string]: {
        score: number | null;
        numericValue?: number;
        displayValue?: string;
        title?: string;
        description?: string;
      };
    };
  };
  loadingExperience?: {
    metrics: {
      [key: string]: {
        percentile: number;
        category: string;
      };
    };
  };
}

export class PageSpeedClient {
  private apiKey: string;
  private baseUrl = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

  constructor(config: PageSpeedConfig) {
    this.apiKey = config.apiKey;
  }

  /**
   * Analyze a URL using Google PageSpeed Insights API
   */
  async analyze(url: string, strategy: 'mobile' | 'desktop' = 'mobile'): Promise<PageSpeedResult> {
    try {
      const response = await axios.get(this.baseUrl, {
        params: {
          url,
          key: this.apiKey,
          strategy,
          category: ['performance', 'accessibility', 'best-practices', 'seo'],
        },
      });

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new Error(`PageSpeed API error: ${error.response?.data?.error?.message || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get Core Web Vitals metrics
   */
  extractCoreWebVitals(result: PageSpeedResult) {
    const audits = result.lighthouseResult.audits;

    return {
      fcp: audits['first-contentful-paint']?.numericValue || 0,
      lcp: audits['largest-contentful-paint']?.numericValue || 0,
      cls: audits['cumulative-layout-shift']?.numericValue || 0,
      tbt: audits['total-blocking-time']?.numericValue || 0,
      tti: audits['interactive']?.numericValue || 0,
      speedIndex: audits['speed-index']?.numericValue || 0,
    };
  }

  /**
   * Get specific recommendations from PageSpeed results
   */
  extractRecommendations(result: PageSpeedResult) {
    const audits = result.lighthouseResult.audits;
    const recommendations = [];

    // Key audits that impact landing page quality
    const keyAudits = [
      'first-contentful-paint',
      'largest-contentful-paint',
      'cumulative-layout-shift',
      'total-blocking-time',
      'server-response-time',
      'render-blocking-resources',
      'uses-optimized-images',
      'uses-text-compression',
      'uses-responsive-images',
      'efficient-animated-content',
      'dom-size',
      'critical-request-chains',
      'viewport',
      'font-display',
    ];

    for (const auditKey of keyAudits) {
      const audit = audits[auditKey];
      if (audit && audit.score !== null && audit.score < 0.9) {
        recommendations.push({
          id: auditKey,
          title: audit.title || auditKey,
          description: audit.description || '',
          displayValue: audit.displayValue || '',
          score: audit.score,
        });
      }
    }

    return recommendations;
  }

  /**
   * Compare mobile vs desktop performance
   */
  async compareStrategies(url: string) {
    const [mobileResult, desktopResult] = await Promise.all([
      this.analyze(url, 'mobile'),
      this.analyze(url, 'desktop'),
    ]);

    return {
      mobile: {
        performance: mobileResult.lighthouseResult.categories.performance.score * 100,
        vitals: this.extractCoreWebVitals(mobileResult),
      },
      desktop: {
        performance: desktopResult.lighthouseResult.categories.performance.score * 100,
        vitals: this.extractCoreWebVitals(desktopResult),
      },
    };
  }
}
