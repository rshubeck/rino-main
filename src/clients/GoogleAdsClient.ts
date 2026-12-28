import { GoogleAdsApi, type Customer, type services } from 'google-ads-api';
import {
  CampaignMetrics,
  GoogleAdsConfig,
  HistoricalQualityScore,
  KeywordQuality,
  QualityScoreData,
} from '../types';

type Row = services.IGoogleAdsRow;

const ACTIVE = `campaign.status = 'ENABLED' AND ad_group.status = 'ENABLED'`;

/** google.ads.googleads.v26.enums.QualityScoreBucket. The library returns the numbers. */
const QUALITY_BUCKETS: Record<string, string> = {
  2: 'Below average',
  3: 'Average',
  4: 'Above average',
  BELOW_AVERAGE: 'Below average',
  AVERAGE: 'Average',
  ABOVE_AVERAGE: 'Above average',
};
const UNKNOWN = 'Unknown';

export class GoogleAdsClient {
  private customer: Customer;

  constructor(config: GoogleAdsConfig) {
    // No developer token: Google retired them on September 9, 2026. Access now
    // belongs to the Google Cloud project that owns the OAuth client.
    const client = new GoogleAdsApi({
      client_id: config.clientId,
      client_secret: config.clientSecret,
    });
    this.customer = client.Customer({
      customer_id: digitsOnly(config.customerId),
      login_customer_id: config.loginCustomerId ? digitsOnly(config.loginCustomerId) : undefined,
      refresh_token: config.refreshToken,
    });
  }

  /**
   * Get Google's Quality Score data for the active keywords that lead to a URL.
   * Google scores keywords, not pages, so this can cover many keywords.
   */
  async getQualityScoreForUrl(finalUrl: string): Promise<QualityScoreData | null> {
    const target = normalizeUrl(finalUrl);

    // keyword_view cannot be filtered by an ad's URL, so find the ad groups first.
    const adRows = await this.run(`
      SELECT ad_group.id, ad_group_ad.ad.final_urls
      FROM ad_group_ad
      WHERE ${ACTIVE} AND ad_group_ad.status = 'ENABLED'
    `);
    const adGroupIds = new Set(
      adRows
        .filter(row => matchesUrl(row.ad_group_ad?.ad?.final_urls, target))
        .map(row => String(row.ad_group?.id))
    );

    // A keyword's own final URL overrides the URL of the ads in its ad group.
    const leadsToTarget = (row: Row): boolean => {
      const own = row.ad_group_criterion?.final_urls;
      return own?.length ? matchesUrl(own, target) : adGroupIds.has(String(row.ad_group?.id));
    };

    const keywordRows = (
      await this.run(`
        SELECT
          campaign.name,
          ad_group.id,
          ad_group.name,
          ad_group_criterion.keyword.text,
          ad_group_criterion.final_urls,
          ad_group_criterion.quality_info.quality_score,
          ad_group_criterion.quality_info.search_predicted_ctr,
          ad_group_criterion.quality_info.creative_quality_score,
          ad_group_criterion.quality_info.post_click_quality_score,
          metrics.clicks,
          metrics.impressions
        FROM keyword_view
        WHERE ${ACTIVE}
          AND ad_group_criterion.status = 'ENABLED'
          AND segments.date DURING LAST_30_DAYS
      `)
    ).filter(leadsToTarget);

    if (keywordRows.length === 0) return null;

    const keywords = keywordRows
      .map((row): KeywordQuality => {
        const info = row.ad_group_criterion?.quality_info;
        return {
          keyword: row.ad_group_criterion?.keyword?.text ?? '',
          campaign: row.campaign?.name ?? '',
          adGroup: row.ad_group?.name ?? '',
          qualityScore: info?.quality_score || undefined,
          expectedCTR: bucketName(info?.search_predicted_ctr),
          adRelevance: bucketName(info?.creative_quality_score),
          landingPageExperience: bucketName(info?.post_click_quality_score),
          clicks: Number(row.metrics?.clicks ?? 0),
          impressions: Number(row.metrics?.impressions ?? 0),
        };
      })
      .sort((a, b) => b.impressions - a.impressions);

    const historyRows = (
      await this.run(`
        SELECT
          segments.date,
          ad_group.id,
          ad_group_criterion.final_urls,
          metrics.historical_quality_score,
          metrics.clicks,
          metrics.impressions
        FROM keyword_view
        WHERE ${ACTIVE}
          AND ad_group_criterion.status = 'ENABLED'
          AND segments.date DURING LAST_30_DAYS
      `)
    ).filter(leadsToTarget);

    return {
      qualityScore: weightedAverage(keywords),
      expectedCTR: commonRating(keywords, 'expectedCTR'),
      adRelevance: commonRating(keywords, 'adRelevance'),
      landingPageExperience: commonRating(keywords, 'landingPageExperience'),
      keywords,
      historicalData: groupByDate(historyRows),
    };
  }

  /**
   * Get all landing pages in active campaigns, including Performance Max
   */
  async getActiveLandingPages(): Promise<string[]> {
    const [ads, assetGroups] = await Promise.all([
      this.run(`
        SELECT ad_group_ad.ad.final_urls
        FROM ad_group_ad
        WHERE ${ACTIVE} AND ad_group_ad.status = 'ENABLED'
      `),
      // Performance Max keeps its URLs on asset groups, not ads.
      this.run(`
        SELECT asset_group.final_urls
        FROM asset_group
        WHERE campaign.status = 'ENABLED' AND asset_group.status = 'ENABLED'
      `),
    ]);

    return Array.from(
      new Set([
        ...ads.flatMap(row => row.ad_group_ad?.ad?.final_urls ?? []),
        ...assetGroups.flatMap(row => row.asset_group?.final_urls ?? []),
      ])
    ).sort();
  }

  /**
   * Get 30-day performance of the ads that use a landing page.
   * Performance Max is not included, because it does not report through ads.
   */
  async getCampaignMetrics(finalUrl: string): Promise<CampaignMetrics> {
    const target = normalizeUrl(finalUrl);
    const rows = (
      await this.run(`
        SELECT
          customer.currency_code,
          campaign.name,
          ad_group_ad.ad.final_urls,
          metrics.clicks,
          metrics.impressions,
          metrics.cost_micros,
          metrics.conversions
        FROM ad_group_ad
        WHERE segments.date DURING LAST_30_DAYS
      `)
    ).filter(row => matchesUrl(row.ad_group_ad?.ad?.final_urls, target));

    const sum = (pick: (row: Row) => unknown) => rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0);
    const clicks = sum(row => row.metrics?.clicks);
    const impressions = sum(row => row.metrics?.impressions);
    const cost = sum(row => row.metrics?.cost_micros) / 1_000_000;
    const conversions = sum(row => row.metrics?.conversions);

    return {
      currencyCode: rows[0]?.customer?.currency_code ?? '',
      clicks,
      impressions,
      cost,
      conversions,
      ctr: impressions ? (clicks / impressions) * 100 : 0,
      avgCpc: clicks ? cost / clicks : 0,
      conversionRate: clicks ? (conversions / clicks) * 100 : 0,
      campaigns: Array.from(new Set(rows.map(row => row.campaign?.name ?? '').filter(Boolean))),
    };
  }

  /** Run a query. Failures are thrown so they are never mistaken for "no data". */
  private async run(query: string): Promise<Row[]> {
    try {
      return await this.customer.query<Row[]>(query);
    } catch (error) {
      throw new Error(`Google Ads API error: ${describeError(error)}`, { cause: error });
    }
  }
}

/** The library throws GoogleAdsFailure objects, which are not Error instances. */
function describeError(error: unknown): string {
  const failure = error as { errors?: { message?: string }[]; message?: string } | null;
  const messages = failure?.errors?.map(e => e.message).filter(Boolean);
  return messages?.length ? messages.join('; ') : failure?.message || String(error);
}

function digitsOnly(customerId: string): string {
  return customerId.replace(/\D/g, '');
}

/** Compare pages by host and path. Protocol, query, fragment and trailing slash are ignored. */
function normalizeUrl(url: string): string | null {
  try {
    const { host, pathname } = new URL(url);
    return host + pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function matchesUrl(urls: string[] | null | undefined, target: string | null): boolean {
  return target !== null && (urls ?? []).some(url => normalizeUrl(url) === target);
}

function bucketName(bucket: unknown): string {
  return QUALITY_BUCKETS[String(bucket)] ?? UNKNOWN;
}

/** Average over scored items by impressions, or evenly if there were none. */
function weightedAverage(items: { qualityScore?: number; impressions: number }[]): number | undefined {
  const scored = items.filter(item => item.qualityScore);
  if (scored.length === 0) return undefined;
  const total = scored.reduce((sum, item) => sum + item.impressions, 0);
  const average = total
    ? scored.reduce((sum, item) => sum + item.qualityScore! * item.impressions, 0) / total
    : scored.reduce((sum, item) => sum + item.qualityScore!, 0) / scored.length;
  return Math.round(average * 10) / 10;
}

function commonRating(
  keywords: KeywordQuality[],
  field: 'expectedCTR' | 'adRelevance' | 'landingPageExperience'
): string {
  const weights = new Map<string, number>();
  for (const keyword of keywords) {
    if (keyword[field] === UNKNOWN) continue;
    // The small constant lets keywords with no impressions break a tie.
    weights.set(keyword[field], (weights.get(keyword[field]) ?? 0) + keyword.impressions + 0.001);
  }
  return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? UNKNOWN;
}

function groupByDate(rows: Row[]): HistoricalQualityScore[] {
  const days = new Map<string, { qualityScore?: number; clicks: number; impressions: number }[]>();
  for (const row of rows) {
    const date = row.segments?.date;
    if (!date) continue;
    const day = days.get(date) ?? [];
    day.push({
      qualityScore: Number(row.metrics?.historical_quality_score ?? 0) || undefined,
      clicks: Number(row.metrics?.clicks ?? 0),
      impressions: Number(row.metrics?.impressions ?? 0),
    });
    days.set(date, day);
  }

  return [...days]
    .map(([date, items]) => {
      const clicks = items.reduce((sum, item) => sum + item.clicks, 0);
      const impressions = items.reduce((sum, item) => sum + item.impressions, 0);
      return {
        date,
        qualityScore: weightedAverage(items),
        clicks,
        impressions,
        ctr: impressions ? clicks / impressions : 0,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
