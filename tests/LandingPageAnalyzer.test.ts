import axios, { InternalAxiosRequestConfig } from 'axios';
import { LandingPageAnalyzer } from '../src/analyzers/LandingPageAnalyzer';
import { ReportGenerator } from '../src/utils/ReportGenerator';
import { pageSpeedResponse } from './fixtures';

jest.mock('google-ads-api', () => ({ GoogleAdsApi: jest.fn() }));

const HTML = `<html><head><meta name="viewport" content="width=device-width"></head>
  <body><h1>Offer</h1><p>Short page.</p><a href="tel:1">Call</a></body></html>`;

const savedEnv = { ...process.env };
const savedAdapter = axios.defaults.adapter;
let strategies: string[];

beforeEach(() => {
  for (const name of Object.keys(process.env)) if (name.startsWith('GOOGLE_ADS_')) delete process.env[name];
  process.env.PAGESPEED_API_KEY = 'test-key';
  strategies = [];
  axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const base = { status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' }, config };
    if (!config.url!.includes('googleapis.com')) return { ...base, data: HTML };
    strategies.push(config.params.strategy);
    return { ...base, data: pageSpeedResponse(config.params.strategy === 'mobile' ? 0.57 : 0.95) };
  };
});
afterEach(() => {
  process.env = { ...savedEnv };
  axios.defaults.adapter = savedAdapter;
});

it('combines page speed and content into one analysis', async () => {
  const result = await new LandingPageAnalyzer().analyze({ url: 'https://example.com', keywords: ['refund'] });
  // Performance 100, content 85 (thin), technical 90 (mobile under 70), mobile 57
  expect(result).toMatchObject({
    performanceScore: 100, contentScore: 85, technicalScore: 90, mobileScore: 57, overallScore: 84, warnings: [],
  });
  expect(result.metrics).toMatchObject({ pageSize: 250000, requestCount: 3, desktopScore: null });
  expect(strategies).toEqual(['mobile']);
  expect(result.recommendations.map(r => r.title)).toEqual([
    'Thin Content', 'Keyword Not on Page: "refund"', 'Render blocking requests',
  ]);
});

it('keeps the mobile score from a mobile run when analyzing desktop', async () => {
  const result = await new LandingPageAnalyzer().analyze({ url: 'https://example.com', strategy: 'desktop' });
  expect(strategies.sort()).toEqual(['desktop', 'mobile']);
  expect(result).toMatchObject({ mobileScore: 57, metrics: { desktopScore: 95 } });
});

it('says so when Google Ads data was asked for but is not set up', async () => {
  const result = await new LandingPageAnalyzer().analyze({ url: 'https://example.com', checkGoogleAds: true });
  expect(result.warnings).toEqual([expect.stringContaining('credentials are not set')]);
});

it('treats the .env.example placeholder as no key', () => {
  process.env.PAGESPEED_API_KEY = 'your_pagespeed_api_key_here';
  expect(() => new LandingPageAnalyzer()).toThrow('PageSpeed API key is required');
});

it("says in every report that the score is not Google's", async () => {
  const analyzer = new LandingPageAnalyzer();
  const reports = new ReportGenerator();
  const analysis = await analyzer.analyze({ url: 'https://example.com' });
  const comparison = await analyzer.compareWithCompetitor('https://example.com', 'https://example.org');

  const lines: string[] = [];
  const log = jest.spyOn(console, 'log').mockImplementation(line => void lines.push(String(line)));
  reports.generateConsoleReport(analysis);
  const single = lines.splice(0).join('\n');
  reports.generateComparisonReport(comparison);
  const compared = lines.join('\n');
  log.mockRestore();

  for (const text of [single, compared, reports.generateJSONReport(analysis)]) {
    expect(text).toContain("not Google's Quality Score");
  }
});
