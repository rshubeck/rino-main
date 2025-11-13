import { GoogleAdsClient } from '../clients/GoogleAdsClient';
import { PageSpeedClient } from '../clients/PageSpeedClient';
import { ContentAnalyzer } from './ContentAnalyzer';
import { QualityScoreCalculator } from './QualityScoreCalculator';
import {
  LandingPageAnalysis,
  AnalyzerOptions,
  PageMetrics,
  Recommendation,
} from '../types';
import { Config } from '../config';

export class LandingPageAnalyzer {
  private googleAdsClient?: GoogleAdsClient;
  private pageSpeedClient: PageSpeedClient;
  private contentAnalyzer: ContentAnalyzer;
  private scoreCalculator: QualityScoreCalculator;

  constructor() {
    // Initialize clients
    if (Config.validateGoogleAdsConfig()) {
      this.googleAdsClient = new GoogleAdsClient(Config.getGoogleAdsConfig());
    }

    if (!Config.validatePageSpeedConfig()) {
      throw new Error('PageSpeed API key is required. Please set PAGESPEED_API_KEY in .env');
    }

    this.pageSpeedClient = new PageSpeedClient(Config.getPageSpeedConfig());
    this.contentAnalyzer = new ContentAnalyzer();
    this.scoreCalculator = new QualityScoreCalculator();
  }

  /**
   * Perform a comprehensive analysis of a landing page
   */
  async analyze(options: AnalyzerOptions): Promise<LandingPageAnalysis> {
    const { url, strategy = 'mobile', checkGoogleAds = false } = options;

    console.log(`Analyzing ${url}...`);

    // Run analyses in parallel where possible
    const [pageSpeedResult, contentMetrics] = await Promise.all([
      this.pageSpeedClient.analyze(url, strategy),
      this.contentAnalyzer.analyze(url),
    ]);

    // Extract metrics from PageSpeed results
    const vitals = this.pageSpeedClient.extractCoreWebVitals(pageSpeedResult);
    const pageSpeedRecommendations = this.pageSpeedClient.extractRecommendations(pageSpeedResult);

    // Build page metrics
    const pageMetrics: PageMetrics = {
      loadTime: vitals.tti,
      firstContentfulPaint: vitals.fcp,
      largestContentfulPaint: vitals.lcp,
      timeToInteractive: vitals.tti,
      cumulativeLayoutShift: vitals.cls,
      totalBlockingTime: vitals.tbt,
      speedIndex: vitals.speedIndex,
      mobileScore: pageSpeedResult.lighthouseResult.categories.performance.score * 100,
      desktopScore: 0, // Will be filled if desktop analysis is run
      pageSize: 0,
      requestCount: 0,
      hasHttps: url.startsWith('https'),
      hasMobileViewport: pageSpeedResult.lighthouseResult.audits.viewport?.score === 1,
      contentQuality: contentMetrics,
    };

    // Calculate individual scores
    const performanceScore = this.scoreCalculator.calculatePerformanceScore(pageMetrics);
    const contentScore = this.scoreCalculator.calculateContentScore(contentMetrics);
    const technicalScore = this.scoreCalculator.calculateTechnicalScore(pageMetrics);
    const mobileScore = pageMetrics.mobileScore;

    // Calculate overall score
    const overallScore = this.scoreCalculator.calculateOverallScore({
      performanceScore,
      contentScore,
      technicalScore,
      mobileScore,
    });

    // Generate recommendations
    const recommendations = this.generateRecommendations(
      pageMetrics,
      contentMetrics,
      pageSpeedRecommendations
    );

    // Get Google Ads quality score if available
    let googleAdsQualityScore;
    if (checkGoogleAds && this.googleAdsClient) {
      try {
        googleAdsQualityScore = await this.googleAdsClient.getQualityScoreForUrl(url) || undefined;
      } catch (error) {
        console.warn('Could not fetch Google Ads quality score:', error);
      }
    }

    const analysis: LandingPageAnalysis = {
      url,
      timestamp: new Date(),
      overallScore,
      performanceScore,
      contentScore,
      technicalScore,
      mobileScore,
      recommendations,
      metrics: pageMetrics,
      googleAdsQualityScore,
    };

    return analysis;
  }

  /**
   * Generate actionable recommendations based on analysis
   */
  private generateRecommendations(
    pageMetrics: PageMetrics,
    contentMetrics: ContentMetrics,
    pageSpeedRecommendations: any[]
  ): Recommendation[] {
    const recommendations: Recommendation[] = [];

    // Performance recommendations
    if (pageMetrics.largestContentfulPaint > 2500) {
      recommendations.push({
        category: 'performance',
        severity: 'critical',
        title: 'Slow Largest Contentful Paint (LCP)',
        description: `Your LCP is ${(pageMetrics.largestContentfulPaint / 1000).toFixed(2)}s, which is above the recommended 2.5s threshold.`,
        impact: 9,
        howToFix: 'Optimize your largest image or text block. Use lazy loading, compress images, and consider using a CDN.',
      });
    }

    if (pageMetrics.cumulativeLayoutShift > 0.1) {
      recommendations.push({
        category: 'performance',
        severity: 'high',
        title: 'High Cumulative Layout Shift (CLS)',
        description: `Your CLS score is ${pageMetrics.cumulativeLayoutShift.toFixed(3)}, which may cause poor user experience.`,
        impact: 8,
        howToFix: 'Set explicit dimensions for images and ads. Avoid inserting content above existing content.',
      });
    }

    if (pageMetrics.totalBlockingTime > 300) {
      recommendations.push({
        category: 'performance',
        severity: 'high',
        title: 'High Total Blocking Time (TBT)',
        description: `Your TBT is ${pageMetrics.totalBlockingTime.toFixed(0)}ms, which delays interactivity.`,
        impact: 7,
        howToFix: 'Minimize JavaScript execution time. Split long tasks, remove unused JavaScript, and defer non-critical scripts.',
      });
    }

    // Content recommendations
    if (!contentMetrics.hasH1) {
      recommendations.push({
        category: 'content',
        severity: 'critical',
        title: 'Missing H1 Heading',
        description: 'Your page is missing an H1 heading, which is crucial for SEO and user experience.',
        impact: 9,
        howToFix: 'Add a clear, descriptive H1 heading that matches your ad message and includes your primary keyword.',
      });
    }

    if (contentMetrics.h1Count > 1) {
      recommendations.push({
        category: 'content',
        severity: 'medium',
        title: 'Multiple H1 Headings',
        description: `Found ${contentMetrics.h1Count} H1 headings. Best practice is to have exactly one.`,
        impact: 5,
        howToFix: 'Use only one H1 heading for your main page title. Use H2-H6 for subheadings.',
      });
    }

    if (!contentMetrics.headingStructure) {
      recommendations.push({
        category: 'content',
        severity: 'medium',
        title: 'Poor Heading Hierarchy',
        description: 'Your headings don\'t follow a logical structure (H1 > H2 > H3).',
        impact: 6,
        howToFix: 'Organize headings hierarchically. Start with H1, then H2 for sections, H3 for subsections, etc.',
      });
    }

    if (contentMetrics.wordCount < 300) {
      recommendations.push({
        category: 'content',
        severity: 'high',
        title: 'Thin Content',
        description: `Your page has only ${contentMetrics.wordCount} words. Google prefers substantial, valuable content.`,
        impact: 8,
        howToFix: 'Add more valuable content that addresses user intent. Aim for at least 300-500 words of quality content.',
      });
    }

    if (!contentMetrics.hasCTA) {
      recommendations.push({
        category: 'ads',
        severity: 'critical',
        title: 'Missing Call-to-Action',
        description: 'No clear call-to-action found on the page.',
        impact: 10,
        howToFix: 'Add a prominent, clear CTA button that matches your ad promise. Make it stand out visually.',
      });
    }

    if (contentMetrics.ctaCount > 3) {
      recommendations.push({
        category: 'ads',
        severity: 'medium',
        title: 'Too Many CTAs',
        description: `Found ${contentMetrics.ctaCount} CTAs. This may confuse users and reduce conversion.`,
        impact: 6,
        howToFix: 'Focus on 1-2 primary CTAs. Remove or de-emphasize secondary actions.',
      });
    }

    if (contentMetrics.totalImages > 0 && contentMetrics.imagesWithAlt < contentMetrics.totalImages) {
      const missingAlt = contentMetrics.totalImages - contentMetrics.imagesWithAlt;
      recommendations.push({
        category: 'technical',
        severity: 'medium',
        title: 'Images Missing Alt Text',
        description: `${missingAlt} of ${contentMetrics.totalImages} images are missing alt text.`,
        impact: 6,
        howToFix: 'Add descriptive alt text to all images for accessibility and SEO.',
      });
    }

    // Technical recommendations
    if (!pageMetrics.hasHttps) {
      recommendations.push({
        category: 'technical',
        severity: 'critical',
        title: 'Not Using HTTPS',
        description: 'Your page is not served over HTTPS, which hurts trust and SEO.',
        impact: 10,
        howToFix: 'Install an SSL certificate and redirect all HTTP traffic to HTTPS.',
      });
    }

    if (!pageMetrics.hasMobileViewport) {
      recommendations.push({
        category: 'mobile',
        severity: 'critical',
        title: 'Missing Mobile Viewport',
        description: 'Your page lacks a proper mobile viewport meta tag.',
        impact: 9,
        howToFix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to your HTML head.',
      });
    }

    if (pageMetrics.mobileScore < 50) {
      recommendations.push({
        category: 'mobile',
        severity: 'critical',
        title: 'Poor Mobile Performance',
        description: `Your mobile performance score is ${pageMetrics.mobileScore.toFixed(0)}/100.`,
        impact: 10,
        howToFix: 'Optimize for mobile: reduce image sizes, minimize JavaScript, improve server response time.',
      });
    }

    // Sort by impact (highest first)
    recommendations.sort((a, b) => b.impact - a.impact);

    return recommendations;
  }

  /**
   * Compare your landing page with a competitor
   */
  async compareWithCompetitor(yourUrl: string, competitorUrl: string) {
    const [yourAnalysis, competitorAnalysis] = await Promise.all([
      this.analyze({ url: yourUrl }),
      this.analyze({ url: competitorUrl }),
    ]);

    return {
      yours: yourAnalysis,
      competitor: competitorAnalysis,
      gap: yourAnalysis.overallScore - competitorAnalysis.overallScore,
      advantages: this.findAdvantages(yourAnalysis, competitorAnalysis),
      improvements: this.findImprovements(yourAnalysis, competitorAnalysis),
    };
  }

  private findAdvantages(yours: LandingPageAnalysis, competitor: LandingPageAnalysis): string[] {
    const advantages: string[] = [];

    if (yours.performanceScore > competitor.performanceScore) {
      advantages.push(`Better performance score (+${(yours.performanceScore - competitor.performanceScore).toFixed(1)})`);
    }
    if (yours.contentScore > competitor.contentScore) {
      advantages.push(`Better content score (+${(yours.contentScore - competitor.contentScore).toFixed(1)})`);
    }
    if (yours.mobileScore > competitor.mobileScore) {
      advantages.push(`Better mobile score (+${(yours.mobileScore - competitor.mobileScore).toFixed(1)})`);
    }

    return advantages;
  }

  private findImprovements(yours: LandingPageAnalysis, competitor: LandingPageAnalysis): string[] {
    const improvements: string[] = [];

    if (competitor.performanceScore > yours.performanceScore) {
      improvements.push(`Improve performance (competitor: ${competitor.performanceScore.toFixed(1)} vs yours: ${yours.performanceScore.toFixed(1)})`);
    }
    if (competitor.contentScore > yours.contentScore) {
      improvements.push(`Improve content quality (competitor: ${competitor.contentScore.toFixed(1)} vs yours: ${yours.contentScore.toFixed(1)})`);
    }
    if (competitor.mobileScore > yours.mobileScore) {
      improvements.push(`Optimize for mobile (competitor: ${competitor.mobileScore.toFixed(1)} vs yours: ${yours.mobileScore.toFixed(1)})`);
    }

    return improvements;
  }
}
