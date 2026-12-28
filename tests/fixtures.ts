import { ContentMetrics, PageMetrics } from '../src/types';
import { PageSpeedResult } from '../src/clients/PageSpeedClient';

export const goodContent: ContentMetrics = {
  headingStructure: true,
  hasH1: true,
  h1Count: 1,
  keywordDensity: 0,
  wordCount: 600,
  hasImages: true,
  imagesWithAlt: 2,
  totalImages: 2,
  hasForm: false,
  hasCTA: true,
  ctaCount: 2,
  internalLinks: 3,
  externalLinks: 0,
  readabilityScore: 70,
  hasMobileViewport: true,
};

export const goodPage: PageMetrics = {
  firstContentfulPaint: 1000,
  largestContentfulPaint: 2000,
  timeToInteractive: 3000,
  cumulativeLayoutShift: 0.05,
  totalBlockingTime: 100,
  speedIndex: 2000,
  mobileScore: 95,
  desktopScore: null,
  accessibilityScore: 90,
  pageSize: 1000,
  requestCount: 10,
  hasHttps: true,
  contentQuality: goodContent,
};

/** A Lighthouse 13 response, trimmed to the parts the tool reads. */
export function pageSpeedResponse(performance = 0.95, finalUrl = 'https://example.com/'): PageSpeedResult {
  return {
    lighthouseResult: {
      finalDisplayedUrl: finalUrl,
      categories: { performance: { score: performance }, accessibility: { score: 0.9 } },
      audits: {
        'first-contentful-paint': { score: 1, numericValue: 1000 },
        'largest-contentful-paint': { score: 0.95, numericValue: 2000 },
        'cumulative-layout-shift': { score: 1, numericValue: 0 },
        'total-blocking-time': { score: 1, numericValue: 100 },
        interactive: { score: 1, numericValue: 3000 },
        'speed-index': { score: 1, numericValue: 1500 },
        'total-byte-weight': { score: 1, numericValue: 250000 },
        'network-requests': { score: 1, details: { items: [{}, {}, {}] } },
        'render-blocking-insight': {
          score: 0,
          title: 'Render blocking requests',
          description: 'Requests are blocking `LCP`. [Learn more](https://example.com/docs).',
          displayValue: 'Est savings of 300 ms',
        },
        'cache-insight': { score: 1, title: 'Use efficient cache lifetimes' },
        'lcp-discovery-insight': { score: null, title: 'LCP request discovery' },
      },
    },
  };
}
