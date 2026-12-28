import { GoogleAdsClient } from '../clients/GoogleAdsClient';
import { PageSpeedClient, PageSpeedInsight } from '../clients/PageSpeedClient';
import { ContentAnalyzer } from './ContentAnalyzer';
import { QualityScoreCalculator } from './QualityScoreCalculator';
import {
  AnalyzerOptions,
  ComparisonResult,
  ContentAnalysis,
  LandingPageAnalysis,
  PageMetrics,
  QualityScoreData,
  Recommendation,
  SCORE_NOTICE,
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
    const { url, strategy = 'mobile', checkGoogleAds = false, keywords = [] } = options;

    // The mobile score always comes from a mobile run, so a desktop analysis needs both.
    const [mobileResult, desktopResult, content] = await Promise.all([
      this.pageSpeedClient.analyze(url, 'mobile'),
      strategy === 'desktop' ? this.pageSpeedClient.analyze(url, 'desktop') : undefined,
      this.contentAnalyzer.analyze(url, keywords),
    ]);
    const mainResult = desktopResult ?? mobileResult;

    // Build page metrics
    const pageMetrics: PageMetrics = {
      ...this.pageSpeedClient.extractLabMetrics(mainResult),
      ...this.pageSpeedClient.extractPageWeight(mainResult),
      mobileScore: this.pageSpeedClient.extractPerformanceScore(mobileResult),
      desktopScore: desktopResult ? this.pageSpeedClient.extractPerformanceScore(desktopResult) : null,
      accessibilityScore: this.pageSpeedClient.extractAccessibilityScore(mainResult),
      hasHttps: (this.pageSpeedClient.extractFinalUrl(mainResult) ?? url).startsWith('https:'),
      contentQuality: content.metrics,
    };

    // Calculate individual scores
    const performanceScore = this.scoreCalculator.calculatePerformanceScore(pageMetrics);
    const contentScore = this.scoreCalculator.calculateContentScore(content.metrics);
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
      content,
      this.pageSpeedClient.extractInsights(mainResult)
    );

    // Get Google's own Quality Score data if asked for
    const warnings: string[] = [];
    let googleAdsQualityScore: QualityScoreData | undefined;
    if (checkGoogleAds) {
      if (!this.googleAdsClient) {
        warnings.push('Google Ads data was skipped because the Google Ads credentials are not set.');
      } else {
        try {
          googleAdsQualityScore = (await this.googleAdsClient.getQualityScoreForUrl(url)) ?? undefined;
          if (!googleAdsQualityScore) {
            warnings.push('No active keywords in this Google Ads account lead to this page.');
          }
        } catch (error) {
          warnings.push(error instanceof Error ? error.message : String(error));
        }
      }
    }

    return {
      url,
      timestamp: new Date(),
      strategy,
      scoreNotice: SCORE_NOTICE,
      overallScore,
      performanceScore,
      contentScore,
      technicalScore,
      mobileScore,
      recommendations,
      metrics: pageMetrics,
      keywordUsage: content.keywordUsage,
      googleAdsQualityScore,
      warnings,
    };
  }

  /**
   * Generate actionable recommendations based on analysis
   */
  private generateRecommendations(
    pageMetrics: PageMetrics,
    content: ContentAnalysis,
    insights: PageSpeedInsight[]
  ): Recommendation[] {
    const contentMetrics = content.metrics;
    const {
      largestContentfulPaint: lcp,
      cumulativeLayoutShift: cls,
      totalBlockingTime: tbt,
    } = pageMetrics;
    const recommendations: Recommendation[] = [];

    // Performance recommendations
    if (lcp !== null && lcp > 2500) {
      recommendations.push({
        category: 'performance',
        severity: 'critical',
        title: 'Slow Largest Contentful Paint (LCP)',
        description: `Your LCP is ${(lcp / 1000).toFixed(2)}s, which is above the recommended 2.5s threshold.`,
        impact: 9,
        howToFix: 'Optimize your largest image or text block. Compress it, load it early (do not lazy-load it), and consider using a CDN.',
      });
    }

    if (cls !== null && cls > 0.1) {
      recommendations.push({
        category: 'performance',
        severity: 'high',
        title: 'High Cumulative Layout Shift (CLS)',
        description: `Your CLS score is ${cls.toFixed(3)}, which may cause poor user experience.`,
        impact: 8,
        howToFix: 'Set explicit dimensions for images and ads. Avoid inserting content above existing content.',
      });
    }

    if (tbt !== null && tbt > 200) {
      recommendations.push({
        category: 'performance',
        severity: 'high',
        title: 'High Total Blocking Time (TBT)',
        description: `Your TBT is ${tbt.toFixed(0)}ms, above the recommended 200ms, which delays interactivity.`,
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
        description: `Your page has only ${contentMetrics.wordCount} words, which may not answer what visitors searched for.`,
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

    if (contentMetrics.ctaCount > 5) {
      recommendations.push({
        category: 'ads',
        severity: 'medium',
        title: 'Too Many CTAs',
        description: `Found ${contentMetrics.ctaCount} different CTAs. This may confuse users and reduce conversion.`,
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

    if (!contentMetrics.hasMobileViewport) {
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

    // Keywords the user asked about
    for (const { keyword, count } of content.keywordUsage) {
      if (count === 0) {
        recommendations.push({
          category: 'ads',
          severity: 'high',
          title: `Keyword Not on Page: "${keyword}"`,
          description: `"${keyword}" does not appear in the page text.`,
          impact: 8,
          howToFix: 'If you bid on this keyword, use it naturally in the H1 and body text, or send its ads to a better matching page.',
        });
      }
    }

    // Lighthouse insights the page fails
    for (const insight of insights) {
      recommendations.push({
        category: 'performance',
        severity: 'low',
        title: insight.title,
        description: insight.displayValue || 'Flagged by Lighthouse.',
        impact: 4,
        howToFix: insight.description,
      });
    }

    // Sort by impact (highest first)
    recommendations.sort((a, b) => b.impact - a.impact);

    return recommendations;
  }

  /**
   * Compare your landing page with a competitor
   */
  async compareWithCompetitor(yourUrl: string, competitorUrl: string): Promise<ComparisonResult> {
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
