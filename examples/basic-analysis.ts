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
    console.log(`Estimated Score: ${analysis.overallScore}/100`);
    console.log(`Rating: ${getQualityRating(analysis.overallScore)}`);
    console.log(`\nPage Speed:`);
    console.log(`  LCP: ${((analysis.metrics.largestContentfulPaint ?? 0) / 1000).toFixed(2)}s`);
    console.log(`  CLS: ${analysis.metrics.cumulativeLayoutShift?.toFixed(3) ?? 'n/a'}`);
    console.log(`  TBT: ${analysis.metrics.totalBlockingTime?.toFixed(0) ?? 'n/a'}ms`);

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

    // To export JSON: fs.writeFileSync('report.json', reportGenerator.generateJSONReport(analysis))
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
