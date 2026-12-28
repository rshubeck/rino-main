# Google Ads Landing Page Optimizer

Analyzes a landing page's speed, content and technical setup, and suggests what to fix before you send Google Ads traffic to it.

> **The 0-100 score is this tool's own estimate. It is not Google's Quality Score.**
> Google's Quality Score is a 1-10 rating that Google gives each keyword, based on expected clickthrough rate, ad relevance and landing page experience. Google does not publish a formula, and a high score here does not mean Google will rate your keywords highly. To see Google's own numbers, connect Google Ads (optional) and use `--google-ads` or `galp quality-score`. They are shown separately and never mixed into the 0-100 score.

## What it does

- **Page speed**: Lighthouse lab results from the PageSpeed Insights API (LCP, FCP, CLS, TBT, TTI, accessibility score)
- **Content**: headings, word count, readability, calls to action, images and alt text, forms, links, and whether your keywords appear
- **Technical**: HTTPS and the mobile viewport tag
- **Google's Quality Score** (optional): Google's 1-10 score and its three components for the keywords that lead to a page, plus the last 30 days of history and ad performance
- **Comparison** with a competitor's page
- **Reports** in the terminal or as JSON

### Limits

- The content check reads the HTML the server sends. It does not run JavaScript, so text or buttons added by scripts are not counted.
- Page speed comes from one lab test and can vary by several points between runs.
- Ad performance does not include Performance Max campaigns, which do not report through ads. `galp list-pages` does include their pages.

## 🛠️ Installation

### Prerequisites
- Node.js 22.12 or higher
- npm

### Install from source

```bash
# Clone the repository
git clone https://github.com/rshubeck/rino-main.git
cd rino-main

# Install dependencies
npm ci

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

Google's shared quota for requests without a key is often used up, so the tool requires a key.

### 2. Get Google Ads API Credentials (Optional)

Only needed to see Google's own Quality Score data:

1. In a Google Cloud project, enable the Google Ads API and apply for **Explorer** access or higher on its Overview page. The default Test level cannot read a real account. See [access levels](https://developers.google.com/google-ads/api/docs/api-policy/access-levels).
2. Create an OAuth2 client in that same project: [OAuth Overview](https://developers.google.com/google-ads/api/docs/oauth/overview)
3. Generate a refresh token as a user who can open the Google Ads account

You do not need a developer token. Google [retired them on September 9, 2026](https://developers.google.com/google-ads/api/docs/get-started/dev-token) and access now belongs to the Cloud project.

### 3. Create .env file

```bash
cp .env.example .env
```

Edit `.env` and add your credentials:

```env
# Required
PAGESPEED_API_KEY=your_pagespeed_api_key_here

# Optional (for Google's own Quality Score data)
GOOGLE_ADS_CLIENT_ID=your_client_id_here
GOOGLE_ADS_CLIENT_SECRET=your_client_secret_here
GOOGLE_ADS_REFRESH_TOKEN=your_refresh_token_here
GOOGLE_ADS_CUSTOMER_ID=your_customer_id_here

# Only if you reach the account through a manager (MCC) account
GOOGLE_ADS_LOGIN_CUSTOMER_ID=
```

`.env` is ignored by Git. Never commit it.

## 📖 Usage

### Analyze a Landing Page

```bash
# Basic analysis (mobile)
galp analyze https://example.com

# Desktop analysis
galp analyze https://example.com --desktop

# Include Google's own Quality Score data
galp analyze https://example.com --google-ads

# Save report to JSON
galp analyze https://example.com --output report.json

# Check whether your keywords appear on the page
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

### Get Google's Quality Score

```bash
# Requires Google Ads API configuration
galp quality-score https://example.com
```

### Setup Help

```bash
galp setup
```

## 📊 Example Output

Shortened, from a small test page:

```
================================================================================
  LANDING PAGE REPORT
================================================================================

URL: http://127.0.0.1:8123/
Analyzed: 12/28/2026, 11:20:22 AM (mobile)

Estimated Landing Page Score: 86/100 (Good)
███████████████████████████████████████████░░░░░░░
The 0-100 score is this tool's own estimate. It is not Google's Quality Score,
which is a 1-10 rating Google assigns to each keyword.

Score Breakdown:

Performance          100/100 ██████████████████████████████
Content Quality      78/100 ███████████████████████░░░░░░░
Technical SEO        70/100 █████████████████████░░░░░░░░░
Mobile Speed         100/100 ██████████████████████████████

Keywords on the Page:

shed repair: 1 (also in title, H1)
plumber: 0

Top Recommendations:

1. [CRITICAL] Not Using HTTPS
   Your page is not served over HTTPS, which hurts trust and SEO.
   → Install an SSL certificate and redirect all HTTP traffic to HTTPS.
   Impact: 10/10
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

## 🎯 How the Estimate Is Calculated

These weights and penalties are this tool's own choices, not Google's.

### Performance Score (0-100)
Each metric scores 100 at Google's "good" limit, 0 at its "poor" limit, and scales between. If Lighthouse does not report a metric, its weight is shared among the others.

| Metric | Weight | 100 at | 0 at |
| --- | --- | --- | --- |
| LCP | 30% | 2.5s | 4s |
| FCP | 15% | 1.8s | 3s |
| CLS | 20% | 0.1 | 0.25 |
| TBT | 20% | 200ms | 600ms |
| TTI | 15% | 3.8s | 7.3s |

### Content Score (0-100)
Starts at 100 and loses points for:
- No H1 (20), or more than one (10)
- Headings that skip levels or do not start with an H1 (10)
- Under 300 words (15), or under 500 (8)
- No call to action (25), or more than 5 different ones (10)
- Alt text on under half the images (12), or under 80% (6)
- Readability below 50 (8)

A form adds 5, up to the maximum of 100.

### Technical Score (0-100)
Starts at 100 and loses points for:
- No HTTPS (30)
- No mobile viewport tag (20)
- A Lighthouse mobile performance score under 50 (20), under 70 (10) or under 90 (5)

### Mobile Score (0-100)
Lighthouse's mobile performance score, even when you analyze desktop.

### Overall Score
- Performance: 25%
- Content: 35%
- Technical: 20%
- Mobile: 20%

### Ratings
- 90-100: Excellent
- 75-89: Good
- 60-74: Average
- 40-59: Below Average
- 0-39: Poor

## 🧪 Development

```bash
npm run build      # compile to dist/
npm run typecheck  # also covers tests and examples
npm run lint
npm test           # all API responses are mocked, so no keys are needed
```

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📄 License

MIT

## 🙏 Acknowledgments

- Uses the [PageSpeed Insights API](https://developers.google.com/speed/docs/insights/v5/get-started) and, through the unofficial [google-ads-api](https://github.com/Opteo/google-ads-api) library, the Google Ads API
- Not affiliated with or endorsed by Google

## 🐛 Troubleshooting

### "PageSpeed API error: API key not valid"
- Verify your API key in `.env`
- Make sure PageSpeed Insights API is enabled in Google Cloud Console
- Check that your API key has no restrictions blocking the API

### "Google Ads API credentials not configured"
- This is normal if you haven't set up Google Ads API yet
- The tool will still work without Google Ads data
- Run `galp setup` for detailed setup instructions

### "No active keywords in this Google Ads account lead to this page"
- Pages match on host and path. `www.example.com` and `example.com` are different hosts.
- Quality Score only exists for Search keywords, so pages used only by Performance Max have none.

### "Could not read https://..."
- The page may be slow, or may block automated visitors
- Check that the address opens in a browser

## 📞 Support

For issues and questions:
1. Check the troubleshooting section above
2. Review the [Google Ads API documentation](https://developers.google.com/google-ads/api)
3. Review the [PageSpeed Insights API documentation](https://developers.google.com/speed/docs/insights/v5/get-started)

## 🗺️ Roadmap

- [ ] Support for batch analysis of multiple URLs
- [ ] Historical tracking and trend analysis
- [ ] Integration with Google Analytics
- [ ] A/B testing recommendations
- [ ] Custom scoring weights
- [ ] HTML report generation
- [ ] WordPress plugin
