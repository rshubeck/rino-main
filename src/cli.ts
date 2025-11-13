#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { LandingPageAnalyzer } from './analyzers/LandingPageAnalyzer';
import { ReportGenerator } from './utils/ReportGenerator';
import { GoogleAdsClient } from './clients/GoogleAdsClient';
import { Config } from './config';
import fs from 'fs';
import path from 'path';

const program = new Command();

program
  .name('galp')
  .description('Google Ads Landing Page Quality Score Optimizer - Like Surfer SEO for Google Ads')
  .version('1.0.0');

program
  .command('analyze')
  .description('Analyze a landing page for Google Ads quality score')
  .argument('<url>', 'URL of the landing page to analyze')
  .option('-m, --mobile', 'Analyze mobile version (default)', true)
  .option('-d, --desktop', 'Analyze desktop version')
  .option('-g, --google-ads', 'Include Google Ads API quality score data')
  .option('-o, --output <file>', 'Save report to JSON file')
  .option('-k, --keywords <keywords>', 'Comma-separated list of keywords to analyze')
  .action(async (url, options) => {
    const spinner = ora('Initializing analyzer...').start();

    try {
      // Validate URL
      new URL(url);

      const analyzer = new LandingPageAnalyzer();
      const reportGenerator = new ReportGenerator();

      spinner.text = 'Analyzing landing page...';

      const strategy = options.desktop ? 'desktop' : 'mobile';
      const keywords = options.keywords ? options.keywords.split(',').map((k: string) => k.trim()) : [];

      const analysis = await analyzer.analyze({
        url,
        strategy,
        checkGoogleAds: options.googleAds,
        keywords,
      });

      spinner.succeed('Analysis complete!');

      // Generate console report
      reportGenerator.generateConsoleReport(analysis);

      // Save to file if requested
      if (options.output) {
        const jsonReport = reportGenerator.generateJSONReport(analysis);
        fs.writeFileSync(options.output, jsonReport);
        console.log(chalk.green(`✓ Report saved to ${options.output}`));
      }
    } catch (error) {
      spinner.fail('Analysis failed');
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('compare')
  .description('Compare your landing page with a competitor')
  .argument('<your-url>', 'Your landing page URL')
  .argument('<competitor-url>', 'Competitor landing page URL')
  .option('-o, --output <file>', 'Save comparison to JSON file')
  .action(async (yourUrl, competitorUrl, options) => {
    const spinner = ora('Analyzing pages...').start();

    try {
      new URL(yourUrl);
      new URL(competitorUrl);

      const analyzer = new LandingPageAnalyzer();
      const reportGenerator = new ReportGenerator();

      const comparison = await analyzer.compareWithCompetitor(yourUrl, competitorUrl);

      spinner.succeed('Comparison complete!');

      reportGenerator.generateComparisonReport(comparison);

      if (options.output) {
        const jsonReport = JSON.stringify(comparison, null, 2);
        fs.writeFileSync(options.output, jsonReport);
        console.log(chalk.green(`✓ Comparison saved to ${options.output}`));
      }
    } catch (error) {
      spinner.fail('Comparison failed');
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('list-pages')
  .description('List all active landing pages in your Google Ads account')
  .action(async () => {
    const spinner = ora('Fetching active landing pages...').start();

    try {
      if (!Config.validateGoogleAdsConfig()) {
        throw new Error('Google Ads API credentials not configured. Please check your .env file.');
      }

      const client = new GoogleAdsClient(Config.getGoogleAdsConfig());
      const pages = await client.getActiveLandingPages();

      spinner.succeed(`Found ${pages.length} active landing pages`);

      if (pages.length === 0) {
        console.log(chalk.yellow('No active landing pages found in your campaigns.'));
      } else {
        console.log('\n' + chalk.bold.underline('Active Landing Pages:') + '\n');
        pages.forEach((url, index) => {
          console.log(chalk.cyan(`${index + 1}. `) + url);
        });
        console.log('');
        console.log(chalk.gray('Tip: Run "galp analyze <url>" to analyze any of these pages'));
      }
    } catch (error) {
      spinner.fail('Failed to fetch landing pages');
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('quality-score')
  .description('Get Google Ads quality score for a landing page')
  .argument('<url>', 'Landing page URL')
  .action(async (url) => {
    const spinner = ora('Fetching quality score data...').start();

    try {
      if (!Config.validateGoogleAdsConfig()) {
        throw new Error('Google Ads API credentials not configured. Please check your .env file.');
      }

      new URL(url);

      const client = new GoogleAdsClient(Config.getGoogleAdsConfig());
      const qualityScore = await client.getQualityScoreForUrl(url);
      const metrics = await client.getCampaignMetrics(url);

      spinner.succeed('Quality score data retrieved');

      console.log('\n' + '='.repeat(80));
      console.log(chalk.bold.cyan('  GOOGLE ADS QUALITY SCORE DATA'));
      console.log('='.repeat(80) + '\n');

      console.log(chalk.bold('URL: ') + chalk.underline(url));
      console.log('');

      if (qualityScore) {
        console.log(chalk.bold.underline('Quality Score Components:'));
        console.log('');
        if (qualityScore.qualityScore) {
          console.log(chalk.bold('Quality Score: ') + chalk.yellow(`${qualityScore.qualityScore}/10`));
        }
        if (qualityScore.expectedCTR) {
          console.log(chalk.bold('Expected CTR: ') + qualityScore.expectedCTR);
        }
        if (qualityScore.landingPageExperience) {
          console.log(chalk.bold('Landing Page Experience: ') + qualityScore.landingPageExperience);
        }
        console.log('');

        if (qualityScore.historicalData && qualityScore.historicalData.length > 0) {
          console.log(chalk.bold.underline('Recent Performance:'));
          console.log('');
          const recent = qualityScore.historicalData.slice(0, 5);
          recent.forEach(data => {
            console.log(
              chalk.gray(`${data.date}: `) +
              `QS: ${data.qualityScore}/10, ` +
              `Clicks: ${data.clicks}, ` +
              `CTR: ${(data.ctr * 100).toFixed(2)}%`
            );
          });
          console.log('');
        }
      } else {
        console.log(chalk.yellow('No quality score data found for this URL.'));
        console.log(chalk.gray('This may mean the URL is not being used in any active campaigns,'));
        console.log(chalk.gray('or insufficient data has been collected.'));
        console.log('');
      }

      if (metrics) {
        console.log(chalk.bold.underline('Campaign Performance (Last 30 Days):'));
        console.log('');
        console.log(chalk.bold('Clicks: ') + metrics.clicks.toLocaleString());
        console.log(chalk.bold('Impressions: ') + metrics.impressions.toLocaleString());
        console.log(chalk.bold('CTR: ') + `${metrics.ctr.toFixed(2)}%`);
        console.log(chalk.bold('Avg CPC: ') + `$${metrics.avgCpc.toFixed(2)}`);
        console.log(chalk.bold('Conversions: ') + metrics.conversions.toFixed(1));
        console.log(chalk.bold('Conversion Rate: ') + `${metrics.conversionRate.toFixed(2)}%`);
        console.log(chalk.bold('Total Cost: ') + `$${metrics.cost.toFixed(2)}`);
        console.log('');
      }

      console.log('='.repeat(80) + '\n');
    } catch (error) {
      spinner.fail('Failed to fetch quality score');
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('setup')
  .description('Setup API credentials')
  .action(() => {
    console.log(chalk.bold.cyan('\nGoogle Ads Landing Page Optimizer - Setup\n'));
    console.log('To use this tool, you need to configure API credentials.\n');

    console.log(chalk.bold('1. Google PageSpeed Insights API Key'));
    console.log('   Get your API key from: https://developers.google.com/speed/docs/insights/v5/get-started');
    console.log('');

    console.log(chalk.bold('2. Google Ads API (Optional - for quality score data)'));
    console.log('   Follow these steps:');
    console.log('   a. Get a developer token: https://developers.google.com/google-ads/api/docs/get-started/dev-token');
    console.log('   b. Create OAuth2 credentials: https://developers.google.com/google-ads/api/docs/oauth/overview');
    console.log('   c. Generate a refresh token');
    console.log('');

    console.log(chalk.bold('3. Create a .env file'));
    console.log('   Copy .env.example to .env and fill in your credentials:');
    console.log(chalk.gray('   $ cp .env.example .env'));
    console.log('');

    const envPath = path.join(process.cwd(), '.env.example');
    if (fs.existsSync(envPath)) {
      console.log(chalk.bold('Example .env file:'));
      console.log(chalk.gray(fs.readFileSync(envPath, 'utf-8')));
    }

    console.log(chalk.yellow('\nNote: Google Ads API access requires approval and can take several days.'));
    console.log(chalk.yellow('The tool will work without it, but won\'t show historical quality scores.\n'));
  });

// Handle unknown commands
program.on('command:*', () => {
  console.error(chalk.red('Invalid command: %s\n'), program.args.join(' '));
  program.help();
});

// Show help if no command provided
if (process.argv.length === 2) {
  program.help();
}

program.parse();
