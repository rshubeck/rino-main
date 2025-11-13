import axios from 'axios';
import * as cheerio from 'cheerio';
import { ContentMetrics } from '../types';

export class ContentAnalyzer {
  /**
   * Analyze the content of a landing page
   */
  async analyze(url: string): Promise<ContentMetrics> {
    try {
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; GoogleAdsLandingPageAnalyzer/1.0)',
        },
        timeout: 10000,
      });

      const html = response.data;
      const $ = cheerio.load(html);

      // Remove script and style tags for text analysis
      $('script, style, noscript').remove();

      const metrics: ContentMetrics = {
        headingStructure: this.checkHeadingStructure($),
        hasH1: $('h1').length > 0,
        h1Count: $('h1').length,
        keywordDensity: 0,
        wordCount: this.getWordCount($),
        hasImages: $('img').length > 0,
        imagesWithAlt: $('img[alt]').length,
        totalImages: $('img').length,
        hasForm: $('form').length > 0,
        hasCTA: this.hasCTA($),
        ctaCount: this.countCTAs($),
        internalLinks: this.countInternalLinks($, url),
        externalLinks: this.countExternalLinks($, url),
        readabilityScore: this.calculateReadability($),
      };

      return metrics;
    } catch (error) {
      console.error('Error analyzing content:', error);
      throw new Error(`Failed to analyze content: ${error}`);
    }
  }

  private checkHeadingStructure($: cheerio.CheerioAPI): boolean {
    // Check if headings follow proper hierarchy (h1 -> h2 -> h3, etc.)
    const headings = $('h1, h2, h3, h4, h5, h6')
      .map((i, el) => parseInt(el.tagName[1]))
      .get();

    if (headings.length === 0) return false;

    // Should start with h1
    if (headings[0] !== 1) return false;

    // Check for proper hierarchy (no skipping levels)
    for (let i = 1; i < headings.length; i++) {
      if (headings[i] - headings[i - 1] > 1) {
        return false;
      }
    }

    return true;
  }

  private getWordCount($: cheerio.CheerioAPI): number {
    const text = $('body').text();
    const words = text.trim().split(/\s+/).filter(word => word.length > 0);
    return words.length;
  }

  private hasCTA($: cheerio.CheerioAPI): boolean {
    // Look for common CTA patterns
    const ctaSelectors = [
      'button[type="submit"]',
      'a.cta',
      'a.btn',
      'button.btn',
      '[class*="call-to-action"]',
      '[id*="cta"]',
    ];

    for (const selector of ctaSelectors) {
      if ($(selector).length > 0) return true;
    }

    // Check for CTA-like text in buttons/links
    const ctaTexts = ['buy', 'sign up', 'get started', 'learn more', 'contact', 'download', 'subscribe', 'order'];
    const buttons = $('button, a.btn, .button, [role="button"]');

    for (const btn of buttons.toArray()) {
      const text = $(btn).text().toLowerCase();
      if (ctaTexts.some(cta => text.includes(cta))) {
        return true;
      }
    }

    return false;
  }

  private countCTAs($: cheerio.CheerioAPI): number {
    const ctaSelectors = [
      'button[type="submit"]',
      'a.cta',
      'a.btn',
      'button.btn',
      '[class*="call-to-action"]',
      '[id*="cta"]',
    ];

    let count = 0;
    ctaSelectors.forEach(selector => {
      count += $(selector).length;
    });

    return count;
  }

  private countInternalLinks($: cheerio.CheerioAPI, baseUrl: string): number {
    const domain = new URL(baseUrl).hostname;
    let count = 0;

    $('a[href]').each((i, el) => {
      const href = $(el).attr('href');
      if (href) {
        if (href.startsWith('/') || href.includes(domain)) {
          count++;
        }
      }
    });

    return count;
  }

  private countExternalLinks($: cheerio.CheerioAPI, baseUrl: string): number {
    const domain = new URL(baseUrl).hostname;
    let count = 0;

    $('a[href]').each((i, el) => {
      const href = $(el).attr('href');
      if (href && href.startsWith('http') && !href.includes(domain)) {
        count++;
      }
    });

    return count;
  }

  /**
   * Calculate a simple readability score (Flesch Reading Ease approximation)
   */
  private calculateReadability($: cheerio.CheerioAPI): number {
    const text = $('body').text();
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const words = text.split(/\s+/).filter(w => w.length > 0);
    const syllables = words.reduce((count, word) => count + this.countSyllables(word), 0);

    if (sentences.length === 0 || words.length === 0) return 0;

    const avgWordsPerSentence = words.length / sentences.length;
    const avgSyllablesPerWord = syllables / words.length;

    // Flesch Reading Ease formula
    const score = 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;

    // Normalize to 0-100, where higher is better
    return Math.max(0, Math.min(100, score));
  }

  private countSyllables(word: string): number {
    word = word.toLowerCase().replace(/[^a-z]/g, '');
    if (word.length <= 3) return 1;

    const vowels = 'aeiouy';
    let count = 0;
    let previousWasVowel = false;

    for (let i = 0; i < word.length; i++) {
      const isVowel = vowels.includes(word[i]);
      if (isVowel && !previousWasVowel) {
        count++;
      }
      previousWasVowel = isVowel;
    }

    // Adjust for silent 'e'
    if (word.endsWith('e')) {
      count--;
    }

    return Math.max(1, count);
  }

  /**
   * Analyze keyword usage and density
   */
  async analyzeKeywords(url: string, keywords: string[]): Promise<Map<string, number>> {
    const response = await axios.get(url);
    const $ = cheerio.load(response.data);
    $('script, style, noscript').remove();

    const text = $('body').text().toLowerCase();
    const keywordCounts = new Map<string, number>();

    keywords.forEach(keyword => {
      const regex = new RegExp(keyword.toLowerCase(), 'gi');
      const matches = text.match(regex);
      keywordCounts.set(keyword, matches ? matches.length : 0);
    });

    return keywordCounts;
  }
}
