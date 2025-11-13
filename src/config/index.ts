import dotenv from 'dotenv';
import { GoogleAdsConfig, PageSpeedConfig } from '../types';

dotenv.config();

export class Config {
  static getGoogleAdsConfig(): GoogleAdsConfig {
    return {
      developerToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '',
      clientId: process.env.GOOGLE_ADS_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_ADS_CLIENT_SECRET || '',
      refreshToken: process.env.GOOGLE_ADS_REFRESH_TOKEN || '',
      customerId: process.env.GOOGLE_ADS_CUSTOMER_ID || '',
    };
  }

  static getPageSpeedConfig(): PageSpeedConfig {
    return {
      apiKey: process.env.PAGESPEED_API_KEY || '',
    };
  }

  static validateGoogleAdsConfig(): boolean {
    const config = this.getGoogleAdsConfig();
    return !!(
      config.developerToken &&
      config.clientId &&
      config.clientSecret &&
      config.refreshToken &&
      config.customerId
    );
  }

  static validatePageSpeedConfig(): boolean {
    const config = this.getPageSpeedConfig();
    return !!config.apiKey;
  }
}
