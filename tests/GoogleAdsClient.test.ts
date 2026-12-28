import { GoogleAdsClient } from '../src/clients/GoogleAdsClient';

const query = jest.fn();
const Customer = jest.fn<object, [unknown]>(() => ({ query }));
const Api = jest.fn<object, [unknown]>(() => ({ Customer }));
jest.mock('google-ads-api', () => ({
  GoogleAdsApi: function (options: unknown) {
    return Api(options);
  },
}));

const config = { clientId: 'id', clientSecret: 'secret', refreshToken: 'token', customerId: '123-456-7890' };
const URL_A = 'https://example.com/a';

/** Answer each query by the resource and fields it asks for. */
function respond(answers: { ads?: object[]; keywords?: object[]; history?: object[]; assetGroups?: object[] }) {
  query.mockImplementation(async (gaql: string) => {
    if (gaql.includes('FROM asset_group')) return answers.assetGroups ?? [];
    if (gaql.includes('FROM ad_group_ad')) return answers.ads ?? [];
    if (gaql.includes('historical_quality_score')) return answers.history ?? [];
    return answers.keywords ?? [];
  });
}

const ad = (id: number, url: string) => ({ ad_group: { id }, ad_group_ad: { ad: { final_urls: [url] } } });
const keyword = (id: number, text: string, quality_info: object, impressions: number, final_urls: string[] = []) => ({
  campaign: { name: 'Search' },
  ad_group: { id, name: `Group ${id}` },
  ad_group_criterion: { keyword: { text }, final_urls, quality_info },
  metrics: { clicks: 1, impressions },
});

beforeEach(() => jest.clearAllMocks());

it('connects without a developer token and with plain account numbers', () => {
  new GoogleAdsClient({ ...config, loginCustomerId: '111-222-3333' });
  expect(Api).toHaveBeenCalledWith({ client_id: 'id', client_secret: 'secret' });
  expect(Customer).toHaveBeenCalledWith({
    customer_id: '1234567890',
    login_customer_id: '1112223333',
    refresh_token: 'token',
  });
});

describe('getQualityScoreForUrl', () => {
  it('maps each component from the right field', async () => {
    respond({
      ads: [ad(1, URL_A)],
      keywords: [
        keyword(1, 'k', { quality_score: 7, search_predicted_ctr: 4, creative_quality_score: 3, post_click_quality_score: 2 }, 10),
      ],
    });
    expect(await new GoogleAdsClient(config).getQualityScoreForUrl(URL_A)).toMatchObject({
      qualityScore: 7,
      expectedCTR: 'Above average',
      adRelevance: 'Average',
      landingPageExperience: 'Below average',
    });
  });

  it('keeps only keywords that lead to the page, weighted by impressions', async () => {
    respond({
      ads: [ad(1, 'https://example.com/a/?utm_source=x'), ad(2, 'https://example.com/ab')],
      keywords: [
        keyword(1, 'big', { quality_score: 8, post_click_quality_score: 4 }, 300),
        keyword(1, 'small', { quality_score: 4, post_click_quality_score: 2 }, 100),
        keyword(1, 'unscored', { quality_score: 0, post_click_quality_score: 0 }, 900),
        keyword(1, 'sent elsewhere', { quality_score: 1 }, 5000, ['https://example.com/other']),
        keyword(2, 'other page', { quality_score: 1 }, 5000),
        keyword(2, 'sent here', { quality_score: 8, post_click_quality_score: 4 }, 0, [URL_A]),
      ],
    });
    const result = (await new GoogleAdsClient(config).getQualityScoreForUrl(URL_A))!;
    expect(result.keywords.map(k => k.keyword)).toEqual(['unscored', 'big', 'small', 'sent here']);
    expect(result.qualityScore).toBe(7); // (8 * 300 + 4 * 100) / 400
    expect(result.landingPageExperience).toBe('Above average');
    expect(result.expectedCTR).toBe('Unknown');
    expect(result.keywords[0].qualityScore).toBeUndefined();
  });

  it('combines keywords into one history entry a day, newest first', async () => {
    const day = (date: string, historical_quality_score: number, clicks: number, impressions: number) => ({
      ad_group: { id: 1 }, segments: { date }, metrics: { historical_quality_score, clicks, impressions },
    });
    respond({
      ads: [ad(1, URL_A)],
      keywords: [keyword(1, 'k', {}, 1)],
      history: [day('2026-12-01', 5, 1, 10), day('2026-12-02', 6, 3, 30), day('2026-12-02', 2, 1, 10)],
    });
    expect((await new GoogleAdsClient(config).getQualityScoreForUrl(URL_A))!.historicalData).toEqual([
      { date: '2026-12-02', qualityScore: 5, clicks: 4, impressions: 40, ctr: 0.1 },
      { date: '2026-12-01', qualityScore: 5, clicks: 1, impressions: 10, ctr: 0.1 },
    ]);
  });

  it('returns null when no keyword leads to the page', async () => {
    respond({ ads: [ad(1, 'https://example.com/b')], keywords: [keyword(1, 'k', {}, 1)] });
    expect(await new GoogleAdsClient(config).getQualityScoreForUrl(URL_A)).toBeNull();
  });

  it('reports an API failure instead of returning no data', async () => {
    query.mockRejectedValue({ errors: [{ message: 'The caller does not have permission' }] });
    await expect(new GoogleAdsClient(config).getQualityScoreForUrl(URL_A)).rejects.toThrow(
      'Google Ads API error: The caller does not have permission'
    );
  });
});

it('lists pages from ads and Performance Max without repeats', async () => {
  respond({
    ads: [ad(1, URL_A), ad(2, URL_A)],
    assetGroups: [{ asset_group: { final_urls: ['https://example.com/pmax'] } }],
  });
  expect(await new GoogleAdsClient(config).getActiveLandingPages()).toEqual([URL_A, 'https://example.com/pmax']);
});

it('adds up campaign metrics for the page', async () => {
  const row = (url: string, clicks: number) => ({
    ...ad(1, url),
    customer: { currency_code: 'USD' },
    campaign: { name: 'Search' },
    metrics: { clicks, impressions: 100, cost_micros: 5_000_000, conversions: 1 },
  });
  respond({ ads: [row(URL_A, 4), row(URL_A, 6), row('https://example.com/b', 99)] });
  expect(await new GoogleAdsClient(config).getCampaignMetrics(URL_A)).toEqual({
    currencyCode: 'USD', clicks: 10, impressions: 200, cost: 10, conversions: 2,
    ctr: 5, avgCpc: 1, conversionRate: 20, campaigns: ['Search'],
  });
});
