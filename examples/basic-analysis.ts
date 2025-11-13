/**
 * Basic example of using the Landing Page Analyzer
 */

import { LandingPageAnalyzer, ReportGenerator } from '../src';

async function main() {
  // Initialize analyzer
  const analyzer = new LandingPageAnalyzer();
  const reportGenerator = new ReportGenerator();

  try {
    console.log('Starting analysis...\n');

    // Analyze a landing page
    const analysis = await analyzer.analyze({
      url: 'https://example.com',
      strategy: 'mobile',
      checkGoogleAds: false, // Set to true if you have Google Ads API configured
    });

    // Display results in console
    reportGenerator.generateConsoleReport(analysis);

    // Access specific metrics
    console.log('\n=== Custom Analysis ===\n');
    console.log(`Overall Score: ${analysis.overallScore}/100`);
    console.log(`Quality Rating: ${getQualityRating(analysis.overallScore)}`);
    console.log(`\nCore Web Vitals:`);
    console.log(`  LCP: ${(analysis.metrics.largestContentfulPaint / 1000).toFixed(2)}s`);
    console.log(`  CLS: ${analysis.metrics.cumulativeLayoutShift.toFixed(3)}`);
    console.log(`  TBT: ${analysis.metrics.totalBlockingTime.toFixed(0)}ms`);

    console.log(`\nContent Quality:`);
    console.log(`  Word Count: ${analysis.metrics.contentQuality.wordCount}`);
    console.log(`  Has CTA: ${analysis.metrics.contentQuality.hasCTA ? 'Yes' : 'No'}`);
    console.log(`  H1 Count: ${analysis.metrics.contentQuality.h1Count}`);

    // Get top 3 recommendations
    console.log(`\n=== Top 3 Critical Issues ===\n`);
    const criticalIssues = analysis.recommendations
      .filter(r => r.severity === 'critical' || r.severity === 'high')
      .slice(0, 3);

    criticalIssues.forEach((rec, index) => {
      console.log(`${index + 1}. ${rec.title}`);
      console.log(`   ${rec.howToFix}\n`);
    });

    // Export to JSON
    const jsonReport = reportGenerator.generateJSONReport(analysis);
    // You can save this to a file if needed
    // fs.writeFileSync('report.json', jsonReport);

  } catch (error) {
    console.error('Error during analysis:', error);
    process.exit(1);
  }
}

function getQualityRating(score: number): string {
  if (score >= 90) return 'Excellent ⭐⭐⭐⭐⭐';
  if (score >= 75) return 'Good ⭐⭐⭐⭐';
  if (score >= 60) return 'Average ⭐⭐⭐';
  if (score >= 40) return 'Below Average ⭐⭐';
  return 'Poor ⭐';
}

// Run the example
main();
