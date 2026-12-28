import { PageMetrics, ContentMetrics } from '../types';

/**
 * Scores a landing page from 0 to 100. The weights and penalties are this tool's
 * own choices. Google does not publish a formula, and this is not its Quality Score.
 */
export class QualityScoreCalculator {
  /**
   * Calculate performance score (0-100) from Lighthouse lab metrics
   */
  calculatePerformanceScore(metrics: PageMetrics): number {
    const weights = {
      lcp: 0.30,  // Largest Contentful Paint
      fcp: 0.15,  // First Contentful Paint
      cls: 0.20,  // Cumulative Layout Shift
      tbt: 0.20,  // Total Blocking Time
      tti: 0.15,  // Time to Interactive
    };

    // Score each metric (0-100)
    const lcpScore = this.scoreLCP(metrics.largestContentfulPaint);
    const fcpScore = this.scoreFCP(metrics.firstContentfulPaint);
    const clsScore = this.scoreCLS(metrics.cumulativeLayoutShift);
    const tbtScore = this.scoreTBT(metrics.totalBlockingTime);
    const ttiScore = this.scoreTTI(metrics.timeToInteractive);

    // Leave out metrics Lighthouse did not report, and share their weight among the rest
    const parts: [number | null, number][] = [
      [lcpScore, weights.lcp],
      [fcpScore, weights.fcp],
      [clsScore, weights.cls],
      [tbtScore, weights.tbt],
      [ttiScore, weights.tti],
    ];
    let total = 0;
    let usedWeight = 0;
    for (const [score, weight] of parts) {
      if (score === null) continue;
      total += score * weight;
      usedWeight += weight;
    }
    if (usedWeight === 0) {
      throw new Error('PageSpeed returned no performance metrics for this page.');
    }

    return Math.round(total / usedWeight);
  }

  /**
   * Calculate content score (0-100) based on content quality factors
   */
  calculateContentScore(metrics: ContentMetrics): number {
    let score = 100;
    const penalties: { [key: string]: number } = {};

    // H1 heading (critical)
    if (!metrics.hasH1) {
      penalties.noH1 = 20;
    } else if (metrics.h1Count > 1) {
      penalties.multipleH1 = 10;
    }

    // Heading structure
    if (!metrics.headingStructure) {
      penalties.badHeadingStructure = 10;
    }

    // Content length
    if (metrics.wordCount < 300) {
      penalties.thinContent = 15;
    } else if (metrics.wordCount < 500) {
      penalties.shortContent = 8;
    }

    // Call-to-action (critical for landing pages)
    if (!metrics.hasCTA) {
      penalties.noCTA = 25;
    } else if (metrics.ctaCount > 5) {
      penalties.tooManyCTAs = 10;
    }

    // Images and alt text
    if (metrics.totalImages > 0) {
      const altTextRatio = metrics.imagesWithAlt / metrics.totalImages;
      if (altTextRatio < 0.5) {
        penalties.missingAltText = 12;
      } else if (altTextRatio < 0.8) {
        penalties.someAltText = 6;
      }
    }

    // Form presence (good for lead gen pages)
    if (metrics.hasForm) {
      score += 5; // Bonus
    }

    // Readability
    if (metrics.readabilityScore < 50) {
      penalties.poorReadability = 8;
    }

    // Apply all penalties
    Object.values(penalties).forEach(penalty => {
      score -= penalty;
    });

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  /**
   * Calculate technical score (0-100) based on technical SEO factors
   */
  calculateTechnicalScore(metrics: PageMetrics): number {
    let score = 100;

    // HTTPS (critical)
    if (!metrics.hasHttps) {
      score -= 30;
    }

    // Mobile viewport
    if (!metrics.contentQuality.hasMobileViewport) {
      score -= 20;
    }

    // Mobile performance
    if (metrics.mobileScore < 50) {
      score -= 20;
    } else if (metrics.mobileScore < 70) {
      score -= 10;
    } else if (metrics.mobileScore < 90) {
      score -= 5;
    }

    return Math.max(0, Math.min(100, Math.round(score)));
  }

  /**
   * Calculate overall score combining all factors
   */
  calculateOverallScore(scores: {
    performanceScore: number;
    contentScore: number;
    technicalScore: number;
    mobileScore: number;
  }): number {
    // This tool's own weighting, not Google's
    const weights = {
      performance: 0.25,
      content: 0.35,
      technical: 0.20,
      mobile: 0.20,
    };

    const score =
      scores.performanceScore * weights.performance +
      scores.contentScore * weights.content +
      scores.technicalScore * weights.technical +
      scores.mobileScore * weights.mobile;

    return Math.round(score);
  }

  /**
   * Map overall score to a plain-language rating
   */
  getQualityRating(score: number): string {
    if (score >= 90) return 'Excellent';
    if (score >= 75) return 'Good';
    if (score >= 60) return 'Average';
    if (score >= 40) return 'Below Average';
    return 'Poor';
  }

  // Each metric scores 100 at Google's "good" limit, 0 at its "poor" limit, and scales between

  private scoreLCP(lcp: number | null): number | null {
    return this.scale(lcp, 2500, 4000);
  }

  private scoreFCP(fcp: number | null): number | null {
    return this.scale(fcp, 1800, 3000);
  }

  private scoreCLS(cls: number | null): number | null {
    return this.scale(cls, 0.1, 0.25);
  }

  private scoreTBT(tbt: number | null): number | null {
    return this.scale(tbt, 200, 600);
  }

  private scoreTTI(tti: number | null): number | null {
    return this.scale(tti, 3800, 7300);
  }

  private scale(value: number | null, good: number, poor: number): number | null {
    if (value === null) return null;
    if (value <= good) return 100;
    if (value >= poor) return 0;
    return 100 - ((value - good) / (poor - good)) * 100;
  }
}
