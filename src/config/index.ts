import dotenv from 'dotenv';
import { GoogleAdsConfig, PageSpeedConfig } from '../types';

dotenv.config({ quiet: true });

/** Read a variable, treating blanks and untouched .env.example placeholders as unset. */
function readEnv(name: string): string {
  const value = (process.env[name] ?? '').trim();
  return /^your_.*_here$/.test(value) ? '' : value;
}

export class Config {
  static getGoogleAdsConfig(): GoogleAdsConfig {
    return {
      clientId: readEnv('GOOGLE_ADS_CLIENT_ID'),
      clientSecret: readEnv('GOOGLE_ADS_CLIENT_SECRET'),
      refreshToken: readEnv('GOOGLE_ADS_REFRESH_TOKEN'),
      customerId: readEnv('GOOGLE_ADS_CUSTOMER_ID'),
      loginCustomerId: readEnv('GOOGLE_ADS_LOGIN_CUSTOMER_ID') || undefined,
    };
  }

  static getPageSpeedConfig(): PageSpeedConfig {
    return { apiKey: readEnv('PAGESPEED_API_KEY') };
  }

  static validateGoogleAdsConfig(): boolean {
    const config = this.getGoogleAdsConfig();
    return !!(config.clientId && config.clientSecret && config.refreshToken && config.customerId);
  }

  static validatePageSpeedConfig(): boolean {
    return !!this.getPageSpeedConfig().apiKey;
  }
}
