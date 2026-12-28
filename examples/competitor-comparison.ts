/**
 * Example: Comparing your landing page with competitors
 */

import { LandingPageAnalyzer } from '../src';

async function main() {
  const analyzer = new LandingPageAnalyzer();

  const yourUrl = 'https://your-site.com/landing-page';
  const competitors = [
    'https://competitor1.com/landing-page',
    'https://competitor2.com/landing-page',
    'https://competitor3.com/landing-page',
  ];

  console.log(`Analyzing ${yourUrl} against ${competitors.length} competitors...\n`);

  // Analyze all pages
  const yourAnalysis = await analyzer.analyze({ url: yourUrl });

  console.log(`Your Estimated Score: ${yourAnalysis.overallScore}/100\n`);
  console.log('Competitor Analysis:\n');

  const competitorResults = [];

  for (const competitorUrl of competitors) {
    console.log(`Analyzing ${competitorUrl}...`);

    const comparison = await analyzer.compareWithCompetitor(yourUrl, competitorUrl);

    competitorResults.push({
      url: competitorUrl,
      score: comparison.competitor.overallScore,
      gap: comparison.gap,
      advantages: comparison.advantages,
      improvements: comparison.improvements,
    });
  }

  // Sort by competitor score (highest first)
  competitorResults.sort((a, b) => b.score - a.score);

  console.log('\n=== Comparison Results ===\n');

  competitorResults.forEach((result, index) => {
    console.log(`${index + 1}. ${result.url}`);
    console.log(`   Score: ${result.score}/100`);
    console.log(`   Gap: ${result.gap > 0 ? '+' : ''}${result.gap.toFixed(1)} points`);

    if (result.advantages.length > 0) {
      console.log(`   Your Advantages:`);
      result.advantages.forEach(adv => console.log(`     ✓ ${adv}`));
    }

    if (result.improvements.length > 0) {
      console.log(`   Areas to Improve:`);
      result.improvements.forEach(imp => console.log(`     ✗ ${imp}`));
    }

    console.log('');
  });

  // Summary
  const avgCompetitorScore = competitorResults.reduce((sum, r) => sum + r.score, 0) / competitorResults.length;
  console.log('=== Summary ===\n');
  console.log(`Your Estimated Score: ${yourAnalysis.overallScore}/100`);
  console.log(`Avg Competitor Score: ${avgCompetitorScore.toFixed(1)}/100`);
  console.log(`Your Position: ${yourAnalysis.overallScore > avgCompetitorScore ? 'Above Average 🎉' : 'Below Average ⚠️'}`);

  // Find weakest area
  const scores = {
    Performance: yourAnalysis.performanceScore,
    Content: yourAnalysis.contentScore,
    Technical: yourAnalysis.technicalScore,
    Mobile: yourAnalysis.mobileScore,
  };

  const weakestArea = Object.entries(scores).reduce((min, [area, score]) =>
    score < min.score ? { area, score } : min
  , { area: '', score: 100 });

  console.log(`\nFocus Area: ${weakestArea.area} (${weakestArea.score}/100)`);
  console.log('Improving this area will have the biggest impact on your overall score.\n');
}

main();
