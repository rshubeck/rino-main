# Google Ads Landing Page Optimizer

> A powerful tool for analyzing and optimizing landing pages for Google Ads Quality Score - Similar to Surfer SEO but focused on Google Ads performance.

## 🚀 Features

- **Real-time PageSpeed Analysis**: Uses Google PageSpeed Insights API to measure Core Web Vitals
- **Google Ads Quality Score Tracking**: Integrates with Google Ads API to fetch historical quality scores
- **Content Analysis**: Analyzes page content, structure, CTAs, and SEO elements
- **Quality Score Calculator**: Calculates a comprehensive quality score based on Google's guidelines
- **Competitor Comparison**: Compare your landing page against competitors
- **Actionable Recommendations**: Get prioritized, specific recommendations to improve your score
- **Beautiful CLI Reports**: Color-coded, easy-to-read console reports
- **JSON Export**: Export detailed reports for further analysis

## 📋 What Gets Analyzed

### Performance Metrics
- ✅ Largest Contentful Paint (LCP)
- ✅ First Contentful Paint (FCP)
- ✅ Cumulative Layout Shift (CLS)
- ✅ Total Blocking Time (TBT)
- ✅ Time to Interactive (TTI)
- ✅ Speed Index
- ✅ Mobile vs Desktop Performance

### Content Quality
- ✅ Heading structure (H1, H2, H3 hierarchy)
- ✅ Word count and readability
- ✅ Call-to-Action (CTA) presence and count
- ✅ Image optimization and alt text
- ✅ Form presence
- ✅ Internal and external links
- ✅ Keyword density (optional)

### Technical SEO
- ✅ HTTPS usage
- ✅ Mobile viewport configuration
- ✅ Mobile-friendliness score
- ✅ Accessibility score

### Google Ads Specific (requires API setup)
- ✅ Quality Score (1-10)
- ✅ Expected CTR rating
- ✅ Landing Page Experience rating
- ✅ Historical quality score data
- ✅ Campaign performance metrics

## 🛠️ Installation

### Prerequisites
- Node.js 16 or higher
- npm or yarn

### Install from source

```bash
# Clone the repository
git clone <your-repo-url>
cd google-ads-landing-page-optimizer

# Install dependencies
npm install

# Build the project
npm run build

# Link for global use (optional)
npm link
```

## ⚙️ Configuration

### 1. Get a Google PageSpeed Insights API Key (Required)

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the PageSpeed Insights API
4. Create credentials (API Key)
5. Copy your API key

### 2. Get Google Ads API Credentials (Optional)

For historical quality score data, you'll need Google Ads API access:

1. Apply for a developer token: [Get Started Guide](https://developers.google.com/google-ads/api/docs/get-started/dev-token)
2. Create OAuth2 credentials: [OAuth Overview](https://developers.google.com/google-ads/api/docs/oauth/overview)
3. Generate a refresh token using the OAuth playground

**Note**: Google Ads API approval can take several days. The tool works without it, but won't show historical quality scores.

### 3. Create .env file

```bash
cp .env.example .env
```

Edit `.env` and add your credentials:

```env
# Required
PAGESPEED_API_KEY=your_pagespeed_api_key_here

# Optional (for Google Ads quality score data)
GOOGLE_ADS_DEVELOPER_TOKEN=your_developer_token_here
GOOGLE_ADS_CLIENT_ID=your_client_id_here
GOOGLE_ADS_CLIENT_SECRET=your_client_secret_here
GOOGLE_ADS_REFRESH_TOKEN=your_refresh_token_here
GOOGLE_ADS_CUSTOMER_ID=your_customer_id_here
```

## 📖 Usage

### Analyze a Landing Page

```bash
# Basic analysis (mobile)
galp analyze https://example.com

# Desktop analysis
galp analyze https://example.com --desktop

# Include Google Ads data
galp analyze https://example.com --google-ads

# Save report to JSON
galp analyze https://example.com --output report.json

# Analyze with specific keywords
galp analyze https://example.com --keywords "landing page,conversion,marketing"
```

### Compare with Competitor

```bash
galp compare https://your-site.com https://competitor.com

# Save comparison
galp compare https://your-site.com https://competitor.com --output comparison.json
```

### List Active Landing Pages

```bash
# Requires Google Ads API configuration
galp list-pages
```

### Get Quality Score Data

```bash
# Requires Google Ads API configuration
galp quality-score https://example.com
```

### Setup Help

```bash
galp setup
```

## 📊 Example Output

```
================================================================================
  GOOGLE ADS LANDING PAGE QUALITY SCORE REPORT
================================================================================

URL: https://example.com
Analyzed: 1/15/2024, 10:30:00 AM

Overall Quality Score: 78/100 (Good)
██████████████████████████████████████░░░░░░░░░░░░░░

Score Breakdown:

Performance              85/100 ██████████████████████████████████████████░░░░░░░░
Content Quality          75/100 █████████████████████████████████████░░░░░░░░░░░
Technical SEO            92/100 ██████████████████████████████████████████████░░
Mobile-Friendly          88/100 ████████████████████████████████████████████░░░░

Core Web Vitals:

First Contentful Paint         1.2s ✓ (target: ≤ 1.8s)
Largest Contentful Paint       2.8s ✗ (target: ≤ 2.5s)
Cumulative Layout Shift        0.05 ✓ (target: ≤ 0.1)
Total Blocking Time            250ms ✓ (target: ≤ 300ms)
Time to Interactive            3.2s ✓ (target: ≤ 3.8s)

Content Analysis:

Word Count: 450
H1 Headings: 1
Heading Structure: Yes ✓
Has CTA: Yes ✓
CTA Count: 2
Images with Alt: 8/10
Readability Score: 72

Top Recommendations:

1. [CRITICAL] Slow Largest Contentful Paint (LCP)
   Your LCP is 2.80s, which is above the recommended 2.5s threshold.
   → Optimize your largest image or text block. Use lazy loading, compress images...
   Impact: 9/10

2. [HIGH] Images Missing Alt Text
   2 of 10 images are missing alt text.
   → Add descriptive alt text to all images for accessibility and SEO.
   Impact: 6/10

================================================================================
```

## 🔧 Programmatic Usage

You can also use this tool programmatically in your Node.js applications:

```typescript
import { LandingPageAnalyzer, ReportGenerator } from 'google-ads-landing-page-optimizer';

const analyzer = new LandingPageAnalyzer();
const reportGenerator = new ReportGenerator();

// Analyze a page
const analysis = await analyzer.analyze({
  url: 'https://example.com',
  strategy: 'mobile',
  checkGoogleAds: true,
  keywords: ['landing page', 'conversion'],
});

// Generate console report
reportGenerator.generateConsoleReport(analysis);

// Get JSON data
const jsonReport = reportGenerator.generateJSONReport(analysis);

// Compare with competitor
const comparison = await analyzer.compareWithCompetitor(
  'https://your-site.com',
  'https://competitor.com'
);
```

## 🎯 Scoring System

### Performance Score (0-100)
Based on Core Web Vitals with weighted importance:
- LCP: 30%
- FCP: 15%
- CLS: 20%
- TBT: 20%
- TTI: 15%

### Content Score (0-100)
Evaluates:
- H1 heading presence and uniqueness (20 points)
- Heading structure (10 points)
- Content length (15 points)
- CTA presence (25 points)
- Image alt text (12 points)
- Readability (8 points)
- Form presence (bonus 5 points)

### Technical Score (0-100)
Checks:
- HTTPS usage (30 points)
- Mobile viewport (20 points)
- Mobile performance (50 points)

### Overall Score
Weighted combination:
- Performance: 25%
- Content: 35%
- Technical: 20%
- Mobile: 20%

### Quality Ratings
- 90-100: Excellent
- 75-89: Good
- 60-74: Average
- 40-59: Below Average
- 0-39: Poor

## 📚 API Reference

### Classes

#### `LandingPageAnalyzer`
Main analyzer class.

```typescript
const analyzer = new LandingPageAnalyzer();

// Analyze a page
await analyzer.analyze(options: AnalyzerOptions): Promise<LandingPageAnalysis>

// Compare with competitor
await analyzer.compareWithCompetitor(yourUrl: string, competitorUrl: string)
```

#### `GoogleAdsClient`
Google Ads API integration.

```typescript
const client = new GoogleAdsClient(config);

// Get quality score for a URL
await client.getQualityScoreForUrl(url: string): Promise<QualityScoreData>

// Get active landing pages
await client.getActiveLandingPages(): Promise<string[]>

// Get campaign metrics
await client.getCampaignMetrics(url: string)
```

#### `PageSpeedClient`
PageSpeed Insights API integration.

```typescript
const client = new PageSpeedClient(config);

// Analyze a page
await client.analyze(url: string, strategy: 'mobile' | 'desktop')

// Compare mobile vs desktop
await client.compareStrategies(url: string)
```

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📄 License

MIT

## 🙏 Acknowledgments

- Built with Google's official APIs
- Inspired by Surfer SEO's content optimization approach
- Uses Google's Core Web Vitals recommendations

## 🐛 Troubleshooting

### "PageSpeed API error: API key not valid"
- Verify your API key in `.env`
- Make sure PageSpeed Insights API is enabled in Google Cloud Console
- Check that your API key has no restrictions blocking the API

### "Google Ads API credentials not configured"
- This is normal if you haven't set up Google Ads API yet
- The tool will still work without Google Ads data
- Run `galp setup` for detailed setup instructions

### "Error analyzing content: timeout"
- The page may be slow to load
- Try increasing the timeout in the code
- Check if the URL is accessible

## 📞 Support

For issues and questions:
1. Check the troubleshooting section above
2. Review the [Google Ads API documentation](https://developers.google.com/google-ads/api)
3. Review the [PageSpeed Insights API documentation](https://developers.google.com/speed/docs/insights/v5/get-started)

## 🗺️ Roadmap

- [ ] Add Lighthouse integration for more detailed audits
- [ ] Support for batch analysis of multiple URLs
- [ ] Historical tracking and trend analysis
- [ ] Integration with Google Analytics
- [ ] A/B testing recommendations
- [ ] Custom scoring weights
- [ ] HTML report generation
- [ ] WordPress plugin
