import { PageMetrics, ContentMetrics } from '../types';

export class QualityScoreCalculator {
  /**
   * Calculate performance score (0-100) based on Core Web Vitals and other metrics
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

    const score =
      lcpScore * weights.lcp +
      fcpScore * weights.fcp +
      clsScore * weights.cls +
      tbtScore * weights.tbt +
      ttiScore * weights.tti;

    return Math.round(score);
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
    } else if (metrics.ctaCount === 0) {
      penalties.weakCTA = 15;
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
    if (!metrics.hasMobileViewport) {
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
    // Weights based on Google Ads quality score factors
    const weights = {
      performance: 0.25,  // Landing page experience includes speed
      content: 0.35,      // Most important: relevance and quality
      technical: 0.20,    // Technical factors affect user experience
      mobile: 0.20,       // Mobile-friendliness is critical
    };

    const score =
      scores.performanceScore * weights.performance +
      scores.contentScore * weights.content +
      scores.technicalScore * weights.technical +
      scores.mobileScore * weights.mobile;

    return Math.round(score);
  }

  /**
   * Map overall score to a quality rating similar to Google Ads
   */
  getQualityRating(score: number): string {
    if (score >= 90) return 'Excellent';
    if (score >= 75) return 'Good';
    if (score >= 60) return 'Average';
    if (score >= 40) return 'Below Average';
    return 'Poor';
  }

  // Individual metric scoring methods (based on Google's recommended thresholds)

  private scoreLCP(lcp: number): number {
    // Good: < 2500ms, Needs improvement: 2500-4000ms, Poor: > 4000ms
    if (lcp <= 2500) return 100;
    if (lcp >= 4000) return 0;
    return 100 - ((lcp - 2500) / 1500) * 100;
  }

  private scoreFCP(fcp: number): number {
    // Good: < 1800ms, Needs improvement: 1800-3000ms, Poor: > 3000ms
    if (fcp <= 1800) return 100;
    if (fcp >= 3000) return 0;
    return 100 - ((fcp - 1800) / 1200) * 100;
  }

  private scoreCLS(cls: number): number {
    // Good: < 0.1, Needs improvement: 0.1-0.25, Poor: > 0.25
    if (cls <= 0.1) return 100;
    if (cls >= 0.25) return 0;
    return 100 - ((cls - 0.1) / 0.15) * 100;
  }

  private scoreTBT(tbt: number): number {
    // Good: < 300ms, Needs improvement: 300-600ms, Poor: > 600ms
    if (tbt <= 300) return 100;
    if (tbt >= 600) return 0;
    return 100 - ((tbt - 300) / 300) * 100;
  }

  private scoreTTI(tti: number): number {
    // Good: < 3800ms, Needs improvement: 3800-7300ms, Poor: > 7300ms
    if (tti <= 3800) return 100;
    if (tti >= 7300) return 0;
    return 100 - ((tti - 3800) / 3500) * 100;
  }
}
