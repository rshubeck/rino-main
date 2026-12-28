import chalk from 'chalk';
import { ComparisonResult, LandingPageAnalysis, QualityScoreData, Recommendation, SCORE_NOTICE } from '../types';
import { QualityScoreCalculator } from '../analyzers/QualityScoreCalculator';

export class ReportGenerator {
  private calculator: QualityScoreCalculator;

  constructor() {
    this.calculator = new QualityScoreCalculator();
  }

  /**
   * Generate a console report of the analysis
   */
  generateConsoleReport(analysis: LandingPageAnalysis): void {
    console.log('\n' + '='.repeat(80));
    console.log(chalk.bold.cyan('  LANDING PAGE REPORT'));
    console.log('='.repeat(80) + '\n');

    // URL and timestamp
    console.log(chalk.bold('URL: ') + chalk.underline(analysis.url));
    console.log(chalk.bold('Analyzed: ') + `${analysis.timestamp.toLocaleString()} (${analysis.strategy})`);
    console.log('');

    // Overall score
    const rating = this.calculator.getQualityRating(analysis.overallScore);
    const scoreColor = this.getScoreColor(analysis.overallScore);
    console.log(chalk.bold('Estimated Landing Page Score: ') + scoreColor(`${analysis.overallScore}/100`) + ` (${rating})`);
    console.log(this.getScoreBar(analysis.overallScore));
    console.log(chalk.yellow(SCORE_NOTICE));
    console.log('');

    // Individual scores
    console.log(chalk.bold.underline('Score Breakdown:'));
    console.log('');
    this.printScoreRow('Performance', analysis.performanceScore);
    this.printScoreRow('Content Quality', analysis.contentScore);
    this.printScoreRow('Technical SEO', analysis.technicalScore);
    this.printScoreRow('Mobile Speed', analysis.mobileScore);
    console.log('');

    // Core Web Vitals
    console.log(chalk.bold.underline('Page Speed (Lighthouse lab test):'));
    console.log('');
    this.printMetric('First Contentful Paint', analysis.metrics.firstContentfulPaint, 'ms', 1800);
    this.printMetric('Largest Contentful Paint', analysis.metrics.largestContentfulPaint, 'ms', 2500);
    this.printMetric('Cumulative Layout Shift', analysis.metrics.cumulativeLayoutShift, '', 0.1);
    this.printMetric('Total Blocking Time', analysis.metrics.totalBlockingTime, 'ms', 200);
    this.printMetric('Time to Interactive', analysis.metrics.timeToInteractive, 'ms', 3800);
    if (analysis.metrics.accessibilityScore !== null) {
      console.log(chalk.bold('Accessibility (not scored)'.padEnd(30)), `${analysis.metrics.accessibilityScore}/100`);
    }
    console.log('');

    // Content metrics
    console.log(chalk.bold.underline('Content Analysis:'));
    console.log('');
    console.log(chalk.bold('Word Count: ') + this.formatValue(analysis.metrics.contentQuality.wordCount, 300));
    console.log(chalk.bold('H1 Headings: ') + this.formatValue(analysis.metrics.contentQuality.h1Count, 1));
    console.log(chalk.bold('Heading Structure: ') + this.formatBoolean(analysis.metrics.contentQuality.headingStructure));
    console.log(chalk.bold('Has CTA: ') + this.formatBoolean(analysis.metrics.contentQuality.hasCTA));
    console.log(chalk.bold('Different CTAs: ') + analysis.metrics.contentQuality.ctaCount);
    console.log(chalk.bold('Images with Alt: ') + `${analysis.metrics.contentQuality.imagesWithAlt}/${analysis.metrics.contentQuality.totalImages}`);
    console.log(chalk.bold('Readability Score (0-100): ') + this.formatValue(analysis.metrics.contentQuality.readabilityScore, 60));
    console.log('');

    if (analysis.keywordUsage.length > 0) {
      console.log(chalk.bold.underline('Keywords on the Page:'));
      console.log('');
      analysis.keywordUsage.forEach(({ keyword, count, inH1, inTitle }) => {
        const places = [inTitle && 'title', inH1 && 'H1'].filter(Boolean).join(', ');
        console.log(chalk.bold(`${keyword}: `) + this.formatValue(count, 1) + (places ? ` (also in ${places})` : ''));
      });
      console.log('');
    }

    // Google Ads Quality Score (if available)
    if (analysis.googleAdsQualityScore) {
      this.printGoogleQualityScore(analysis.googleAdsQualityScore);
    }

    analysis.warnings.forEach(warning => console.log(chalk.yellow(`Note: ${warning}`) + '\n'));

    // Recommendations
    if (analysis.recommendations.length > 0) {
      console.log(chalk.bold.underline('Top Recommendations:'));
      console.log('');

      const topRecommendations = analysis.recommendations.slice(0, 10);
      topRecommendations.forEach((rec, index) => {
        this.printRecommendation(rec, index + 1);
      });

      if (analysis.recommendations.length > 10) {
        console.log(chalk.gray(`... and ${analysis.recommendations.length - 10} more recommendations`));
      }
    }

    console.log('\n' + '='.repeat(80) + '\n');
  }

  /**
   * Print Google's own Quality Score data
   */
  printGoogleQualityScore(data: QualityScoreData): void {
    console.log(chalk.bold.underline("Google's Quality Score (from Google Ads):"));
    console.log('');
    const scored = data.keywords.filter(k => k.qualityScore).length;
    console.log(
      chalk.bold('Average Quality Score: ') +
        (data.qualityScore
          ? chalk.yellow(`${data.qualityScore}/10`) + ` (${scored} of ${data.keywords.length} keywords scored, weighted by impressions)`
          : `Google has not scored any of the ${data.keywords.length} keywords yet`)
    );
    console.log(chalk.bold('Expected CTR: ') + data.expectedCTR);
    console.log(chalk.bold('Ad Relevance: ') + data.adRelevance);
    console.log(chalk.bold('Landing Page Experience: ') + data.landingPageExperience);
    console.log('');
    data.keywords.slice(0, 10).forEach(k => {
      console.log(`  ${k.qualityScore ? `${k.qualityScore}/10` : 'n/a'}  ${k.keyword}` + chalk.gray(` (${k.impressions} impressions, ${k.campaign})`));
    });
    if (data.keywords.length > 10) {
      console.log(chalk.gray(`  ... and ${data.keywords.length - 10} more keywords`));
    }
    console.log('');
  }

  /**
   * Generate a JSON report
   */
  generateJSONReport(analysis: LandingPageAnalysis): string {
    return JSON.stringify(analysis, null, 2);
  }

  /**
   * Generate a summary for comparison
   */
  generateComparisonReport(comparison: ComparisonResult): void {
    console.log('\n' + '='.repeat(80));
    console.log(chalk.bold.cyan('  COMPETITOR COMPARISON REPORT'));
    console.log('='.repeat(80) + '\n');

    console.log(chalk.bold('Your Page: ') + comparison.yours.url);
    console.log(chalk.bold('Competitor: ') + comparison.competitor.url);
    console.log('');

    console.log(chalk.bold('Estimated Score Comparison:'));
    console.log('');
    console.log(chalk.bold('Your Score: ') + this.getScoreColor(comparison.yours.overallScore)(`${comparison.yours.overallScore}/100`));
    console.log(chalk.bold('Competitor: ') + this.getScoreColor(comparison.competitor.overallScore)(`${comparison.competitor.overallScore}/100`));
    console.log(chalk.bold('Gap: ') + this.formatGap(comparison.gap));
    console.log(chalk.yellow(SCORE_NOTICE));
    console.log('');

    if (comparison.advantages.length > 0) {
      console.log(chalk.bold.green('Your Advantages:'));
      comparison.advantages.forEach((adv: string) => {
        console.log(chalk.green('  ✓ ' + adv));
      });
      console.log('');
    }

    if (comparison.improvements.length > 0) {
      console.log(chalk.bold.red('Areas to Improve:'));
      comparison.improvements.forEach((imp: string) => {
        console.log(chalk.red('  ✗ ' + imp));
      });
      console.log('');
    }

    console.log('='.repeat(80) + '\n');
  }

  private printScoreRow(label: string, score: number): void {
    const scoreColor = this.getScoreColor(score);
    const bar = this.getScoreBar(score, 30);
    console.log(chalk.bold(`${label.padEnd(20)}`), scoreColor(`${score}/100`), bar);
  }

  private printMetric(label: string, value: number | null, unit: string, threshold: number): void {
    if (value === null) {
      console.log(chalk.bold(label.padEnd(30)), chalk.gray('not reported'));
      return;
    }

    const displayValue = unit === 'ms' ? (value / 1000).toFixed(2) + 's' : value.toFixed(3);
    const thresholdDisplay = unit === 'ms' ? (threshold / 1000).toFixed(2) + 's' : threshold.toFixed(3);

    const color = value <= threshold ? chalk.green : chalk.red;
    const status = value <= threshold ? '✓' : '✗';

    console.log(
      chalk.bold(`${label.padEnd(30)}`),
      color(`${displayValue.padStart(8)} ${status}`),
      chalk.gray(`(target: ≤ ${thresholdDisplay})`)
    );
  }

  private printRecommendation(rec: Recommendation, index: number): void {
    const severityColor = {
      critical: chalk.red,
      high: chalk.yellow,
      medium: chalk.blue,
      low: chalk.gray,
    };

    const color = severityColor[rec.severity];
    console.log(color(`${index}. [${rec.severity.toUpperCase()}] ${rec.title}`));
    console.log(chalk.gray(`   ${rec.description}`));
    console.log(chalk.cyan(`   → ${rec.howToFix}`));
    console.log(chalk.gray(`   Impact: ${rec.impact}/10`));
    console.log('');
  }

  private getScoreColor(score: number): chalk.Chalk {
    if (score >= 90) return chalk.green.bold;
    if (score >= 75) return chalk.green;
    if (score >= 60) return chalk.yellow;
    if (score >= 40) return chalk.red;
    return chalk.red.bold;
  }

  private getScoreBar(score: number, width: number = 50): string {
    const filled = Math.round((score / 100) * width);
    const empty = width - filled;

    const color = this.getScoreColor(score);
    return color('█'.repeat(filled)) + chalk.gray('░'.repeat(empty));
  }

  private formatValue(value: number, threshold: number): string {
    if (value >= threshold) {
      return chalk.green(value.toString());
    } else {
      return chalk.red(value.toString());
    }
  }

  private formatBoolean(value: boolean): string {
    return value ? chalk.green('Yes ✓') : chalk.red('No ✗');
  }

  private formatGap(gap: number): string {
    if (gap > 0) {
      return chalk.green(`+${gap.toFixed(1)} (You're ahead!)`);
    } else if (gap < 0) {
      return chalk.red(`${gap.toFixed(1)} (Behind)`);
    } else {
      return chalk.yellow('0 (Tied)');
    }
  }
}
