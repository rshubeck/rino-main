# Usage Examples

Scores from 0 to 100 in these examples are this tool's own estimate, not Google's Quality Score.

## Basic Analysis

### Analyze Your Landing Page

```bash
galp analyze https://example.com/landing-page
```

This will:
- Fetch PageSpeed Insights data
- Analyze content structure
- Calculate estimated scores
- Generate actionable recommendations

### Save Report for Later

```bash
galp analyze https://example.com/landing-page --output report.json
```

The JSON report includes all metrics and can be used for:
- Tracking improvements over time
- Creating custom dashboards
- Further data analysis

## Advanced Analysis

### Include Google's Quality Score

```bash
galp analyze https://example.com/landing-page --google-ads
```

Requires Google Ads API configuration. This adds:
- Google's own Quality Score (1-10) for the keywords that lead to the page
- Expected CTR, ad relevance and landing page experience ratings

### Analyze Desktop Version

```bash
galp analyze https://example.com/landing-page --desktop
```

By default, the tool analyzes the mobile version. The Mobile Speed score always comes from a mobile test.

### Track Specific Keywords

```bash
galp analyze https://example.com/landing-page --keywords "buy shoes,nike,running shoes"
```

This shows how often each keyword appears on the page, and whether it is in the title or H1.

## Competitor Analysis

### Compare with Competitor

```bash
galp compare https://your-site.com/landing https://competitor.com/landing
```

This shows:
- Side-by-side score comparison
- Your advantages
- Areas where competitor is winning
- Gap analysis

### Save Comparison Report

```bash
galp compare https://your-site.com https://competitor.com --output comparison.json
```

## Google Ads Integration

### List All Your Landing Pages

```bash
galp list-pages
```

Shows the landing pages in your active Google Ads campaigns, including Performance Max.

### Get Quality Score for Specific Page

```bash
galp quality-score https://example.com/landing-page
```

Retrieves:
- Quality Score components
- 30-day ad performance
- Quality Score for the most recent days

## Programmatic Usage

### Basic Analysis in Node.js

```javascript
const { LandingPageAnalyzer } = require('google-ads-landing-page-optimizer');

async function analyzePage() {
  const analyzer = new LandingPageAnalyzer();

  const result = await analyzer.analyze({
    url: 'https://example.com',
    strategy: 'mobile',
  });

  console.log(`Score: ${result.overallScore}/100`);
  console.log(`Performance: ${result.performanceScore}/100`);
  console.log(`Content: ${result.contentScore}/100`);
}

analyzePage();
```

### Compare Multiple Competitors

```javascript
const { LandingPageAnalyzer } = require('google-ads-landing-page-optimizer');

async function compareMultiple() {
  const analyzer = new LandingPageAnalyzer();
  const yourUrl = 'https://your-site.com';
  const competitors = [
    'https://competitor1.com',
    'https://competitor2.com',
    'https://competitor3.com',
  ];

  for (const competitor of competitors) {
    const comparison = await analyzer.compareWithCompetitor(yourUrl, competitor);
    console.log(`\nVs ${competitor}:`);
    console.log(`Gap: ${comparison.gap.toFixed(1)} points`);
    console.log(`Advantages: ${comparison.advantages.join(', ')}`);
  }
}

compareMultiple();
```

### Track All Active Landing Pages

```javascript
const { GoogleAdsClient, LandingPageAnalyzer } = require('google-ads-landing-page-optimizer');
const { Config } = require('google-ads-landing-page-optimizer');

async function analyzeAllPages() {
  const client = new GoogleAdsClient(Config.getGoogleAdsConfig());
  const analyzer = new LandingPageAnalyzer();

  // Get all active landing pages
  const pages = await client.getActiveLandingPages();

  console.log(`Analyzing ${pages.length} pages...`);

  const results = [];
  for (const url of pages) {
    const analysis = await analyzer.analyze({
      url,
      checkGoogleAds: true
    });

    results.push({
      url,
      score: analysis.overallScore,
      qualityScore: analysis.googleAdsQualityScore?.qualityScore,
    });
  }

  // Sort by score
  results.sort((a, b) => b.score - a.score);

  console.log('\nResults:');
  results.forEach((r, i) => {
    console.log(`${i + 1}. ${r.url}: ${r.score}/100 (QS: ${r.qualityScore || 'N/A'}/10)`);
  });
}

analyzeAllPages();
```

### Custom Reporting

```javascript
const { LandingPageAnalyzer } = require('google-ads-landing-page-optimizer');
const fs = require('fs');

async function customReport() {
  const analyzer = new LandingPageAnalyzer();
  const analysis = await analyzer.analyze({
    url: 'https://example.com',
  });

  // Create custom HTML report
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Landing Page Report</title>
      <style>
        body { font-family: Arial, sans-serif; max-width: 800px; margin: 50px auto; }
        .score { font-size: 48px; font-weight: bold; color: #4CAF50; }
        .metric { padding: 10px; margin: 10px 0; background: #f5f5f5; }
        .critical { color: #f44336; }
        .high { color: #ff9800; }
      </style>
    </head>
    <body>
      <h1>Landing Page Report</h1>
      <p>URL: ${analysis.url}</p>
      <div class="score">${analysis.overallScore}/100</div>

      <h2>Scores</h2>
      <div class="metric">Performance: ${analysis.performanceScore}/100</div>
      <div class="metric">Content: ${analysis.contentScore}/100</div>
      <div class="metric">Technical: ${analysis.technicalScore}/100</div>
      <div class="metric">Mobile: ${analysis.mobileScore}/100</div>

      <h2>Top Issues</h2>
      ${analysis.recommendations.slice(0, 5).map(rec => `
        <div class="metric ${rec.severity}">
          <strong>[${rec.severity.toUpperCase()}] ${rec.title}</strong>
          <p>${rec.description}</p>
          <p><em>How to fix: ${rec.howToFix}</em></p>
        </div>
      `).join('')}
    </body>
    </html>
  `;

  fs.writeFileSync('report.html', html);
  console.log('Report saved to report.html');
}

customReport();
```

### Batch Analysis with CSV Export

```javascript
const { LandingPageAnalyzer } = require('google-ads-landing-page-optimizer');
const fs = require('fs');

async function batchAnalysis() {
  const analyzer = new LandingPageAnalyzer();

  const urls = [
    'https://example.com/page1',
    'https://example.com/page2',
    'https://example.com/page3',
  ];

  const results = [];

  for (const url of urls) {
    console.log(`Analyzing ${url}...`);
    const analysis = await analyzer.analyze({ url });

    results.push({
      url,
      overall: analysis.overallScore,
      performance: analysis.performanceScore,
      content: analysis.contentScore,
      technical: analysis.technicalScore,
      mobile: analysis.mobileScore,
      lcp: analysis.metrics.largestContentfulPaint,
      cls: analysis.metrics.cumulativeLayoutShift,
      hasCTA: analysis.metrics.contentQuality.hasCTA,
      wordCount: analysis.metrics.contentQuality.wordCount,
    });
  }

  // Create CSV
  const csv = [
    'URL,Overall,Performance,Content,Technical,Mobile,LCP,CLS,Has CTA,Word Count',
    ...results.map(r =>
      `${r.url},${r.overall},${r.performance},${r.content},${r.technical},${r.mobile},${r.lcp},${r.cls},${r.hasCTA},${r.wordCount}`
    )
  ].join('\n');

  fs.writeFileSync('batch-analysis.csv', csv);
  console.log('Results saved to batch-analysis.csv');
}

batchAnalysis();
```

## CI/CD Integration

### GitHub Actions Example

```yaml
name: Landing Page Quality Check

on:
  pull_request:
    branches: [ main ]

jobs:
  quality-check:
    runs-on: ubuntu-latest

    steps:
    - uses: actions/checkout@v4
      with:
        repository: rshubeck/rino-main

    - name: Setup Node.js
      uses: actions/setup-node@v4
      with:
        node-version: '22'

    - name: Install and build
      run: |
        npm ci
        npm run build
        npm link

    - name: Analyze landing page
      env:
        PAGESPEED_API_KEY: ${{ secrets.PAGESPEED_API_KEY }}
      run: |
        galp analyze https://staging.example.com/landing --output report.json

    - name: Check minimum score
      run: |
        SCORE=$(jq '.overallScore' report.json)
        if [ $SCORE -lt 75 ]; then
          echo "Estimated score too low: $SCORE/100"
          exit 1
        fi
```

## Best Practices

### 1. Regular Monitoring

Set up a cron job to analyze your pages weekly:

```bash
#!/bin/bash
# save as: landing-page-monitor.sh

DATE=$(date +%Y-%m-%d)
OUTPUT_DIR="./reports"

mkdir -p $OUTPUT_DIR

galp analyze https://example.com/landing \
  --google-ads \
  --output "$OUTPUT_DIR/report-$DATE.json"

# Compare with last week
LAST_WEEK=$(date -d '7 days ago' +%Y-%m-%d)
if [ -f "$OUTPUT_DIR/report-$LAST_WEEK.json" ]; then
  echo "Comparing with last week..."
  # Add comparison logic here
fi
```

### 2. A/B Testing Analysis

Analyze both variants:

```bash
galp analyze https://example.com/landing-a --output variant-a.json
galp analyze https://example.com/landing-b --output variant-b.json

# Compare results
galp compare https://example.com/landing-a https://example.com/landing-b
```

### 3. Pre-deployment Check

Before pushing changes live:

```bash
# Analyze staging
galp analyze https://staging.example.com/landing --output staging.json

# Compare with production
galp compare https://staging.example.com/landing https://example.com/landing

# Only deploy if staging score is higher
```
