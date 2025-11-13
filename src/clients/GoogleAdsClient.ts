import { GoogleAdsApi, Customer } from 'google-ads-api';
import { GoogleAdsConfig, QualityScoreData, HistoricalQualityScore } from '../types';

export class GoogleAdsClient {
  private client: GoogleAdsApi;
  private customerId: string;

  constructor(config: GoogleAdsConfig) {
    this.client = new GoogleAdsApi({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      developer_token: config.developerToken,
    });
    this.customerId = config.customerId;
  }

  /**
   * Get quality score data for a landing page URL
   * Note: Quality Score is calculated over time and is not real-time
   */
  async getQualityScoreForUrl(finalUrl: string): Promise<QualityScoreData | null> {
    try {
      const customer = this.client.Customer({
        customer_id: this.customerId,
        refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN!,
      });

      // Query for keywords associated with this final URL
      const query = `
        SELECT
          ad_group_criterion.quality_info.quality_score,
          ad_group_criterion.quality_info.creative_quality_score,
          ad_group_criterion.quality_info.post_click_quality_score,
          metrics.historical_quality_score,
          metrics.clicks,
          metrics.impressions,
          metrics.ctr,
          segments.date
        FROM keyword_view
        WHERE
          ad_group_ad.ad.final_urls CONTAINS '${finalUrl}'
          AND segments.date DURING LAST_30_DAYS
        ORDER BY segments.date DESC
      `;

      const results = await customer.query(query);

      if (results.length === 0) {
        return null;
      }

      // Process results to get quality score data
      const qualityScores = results.map((row: any) => ({
        date: row.segments.date,
        qualityScore: row.ad_group_criterion?.quality_info?.quality_score || 0,
        clicks: row.metrics.clicks || 0,
        impressions: row.metrics.impressions || 0,
        ctr: row.metrics.ctr || 0,
      }));

      // Get the most recent quality score
      const latestScore = qualityScores[0];

      // Map creative_quality_score (expected CTR) and post_click_quality_score (landing page experience)
      const latestResult = results[0];
      const creativeScore = latestResult.ad_group_criterion?.quality_info?.creative_quality_score;
      const postClickScore = latestResult.ad_group_criterion?.quality_info?.post_click_quality_score;

      return {
        qualityScore: latestScore.qualityScore,
        expectedCTR: this.mapQualityLevel(creativeScore),
        adRelevance: 'Not available via API',
        landingPageExperience: this.mapQualityLevel(postClickScore),
        historicalData: qualityScores,
      };
    } catch (error) {
      console.error('Error fetching quality score from Google Ads API:', error);
      return null;
    }
  }

  /**
   * Get all landing pages being used in active campaigns
   */
  async getActiveLandingPages(): Promise<string[]> {
    try {
      const customer = this.client.Customer({
        customer_id: this.customerId,
        refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN!,
      });

      const query = `
        SELECT
          ad_group_ad.ad.final_urls
        FROM ad_group_ad
        WHERE
          ad_group_ad.status = 'ENABLED'
          AND campaign.status = 'ENABLED'
      `;

      const results = await customer.query(query);
      const urls = new Set<string>();

      results.forEach((row: any) => {
        if (row.ad_group_ad?.ad?.final_urls) {
          row.ad_group_ad.ad.final_urls.forEach((url: string) => {
            urls.add(url);
          });
        }
      });

      return Array.from(urls);
    } catch (error) {
      console.error('Error fetching active landing pages:', error);
      return [];
    }
  }

  /**
   * Get campaign performance metrics for a specific landing page
   */
  async getCampaignMetrics(finalUrl: string) {
    try {
      const customer = this.client.Customer({
        customer_id: this.customerId,
        refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN!,
      });

      const query = `
        SELECT
          metrics.clicks,
          metrics.impressions,
          metrics.ctr,
          metrics.average_cpc,
          metrics.cost_micros,
          metrics.conversions,
          metrics.conversion_rate,
          campaign.name
        FROM ad_group_ad
        WHERE
          ad_group_ad.ad.final_urls CONTAINS '${finalUrl}'
          AND segments.date DURING LAST_30_DAYS
      `;

      const results = await customer.query(query);

      // Aggregate metrics
      const aggregated = {
        clicks: 0,
        impressions: 0,
        ctr: 0,
        avgCpc: 0,
        cost: 0,
        conversions: 0,
        conversionRate: 0,
        campaigns: [] as string[],
      };

      results.forEach((row: any) => {
        aggregated.clicks += row.metrics.clicks || 0;
        aggregated.impressions += row.metrics.impressions || 0;
        aggregated.cost += (row.metrics.cost_micros || 0) / 1000000;
        aggregated.conversions += row.metrics.conversions || 0;
        if (row.campaign?.name) {
          aggregated.campaigns.push(row.campaign.name);
        }
      });

      if (aggregated.impressions > 0) {
        aggregated.ctr = (aggregated.clicks / aggregated.impressions) * 100;
      }
      if (aggregated.clicks > 0) {
        aggregated.avgCpc = aggregated.cost / aggregated.clicks;
        aggregated.conversionRate = (aggregated.conversions / aggregated.clicks) * 100;
      }

      return aggregated;
    } catch (error) {
      console.error('Error fetching campaign metrics:', error);
      return null;
    }
  }

  private mapQualityLevel(score: string | undefined): string {
    if (!score) return 'Unknown';
    switch (score.toUpperCase()) {
      case 'ABOVE_AVERAGE':
        return 'Above Average';
      case 'AVERAGE':
        return 'Average';
      case 'BELOW_AVERAGE':
        return 'Below Average';
      default:
        return score;
    }
  }
}
