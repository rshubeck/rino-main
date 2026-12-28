import axios from 'axios';
import * as cheerio from 'cheerio';
import { ContentAnalysis, KeywordUsage } from '../types';

/** Elements that already say they are a call to action, whatever their text. */
const CTA_SELECTOR = [
  'button[type="submit"]',
  'input[type="submit"]',
  'a.cta',
  'a.btn',
  'button.btn',
  '[class*="call-to-action"]',
  'a[id*="cta"]',
  'button[id*="cta"]',
  'a[href^="tel:"]',
].join(', ');

const CTA_TEXT =
  /\b(buy|sign up|get started|learn more|contact|download|subscribe|order|book|schedule|call|request|free (consultation|quote|trial|case review))\b/i;

const BLOCK_ELEMENTS =
  'address, article, aside, blockquote, br, button, dd, div, dt, fieldset, figcaption, footer, form, h1, h2, h3, h4, h5, h6, header, hr, label, li, main, nav, ol, option, p, pre, section, table, td, th, tr, ul';

export class ContentAnalyzer {
  /**
   * Fetch a landing page and analyze its content.
   * This reads the HTML the server sends and does not run the page's JavaScript.
   */
  async analyze(url: string, keywords: string[] = []): Promise<ContentAnalysis> {
    let html: unknown;
    let finalUrl: string;
    try {
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; GoogleAdsLandingPageAnalyzer/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        responseType: 'text',
        timeout: 20000,
      });
      html = response.data;
      finalUrl = response.request?.res?.responseUrl || url;

      const contentType = String(response.headers?.['content-type'] ?? 'text/html');
      if (!/html/i.test(contentType)) {
        throw new Error(`expected a web page but got ${contentType}`);
      }
    } catch (error) {
      throw new Error(`Could not read ${url}: ${error instanceof Error ? error.message : error}`, { cause: error });
    }

    return this.analyzeHtml(String(html), finalUrl, keywords);
  }

  /**
   * Analyze HTML that has already been fetched
   */
  analyzeHtml(html: string, url: string, keywords: string[] = []): ContentAnalysis {
    const $ = cheerio.load(html);
    const title = $('head title').first().text();
    const h1 = $('h1').toArray().map(el => $(el).text()).join(' ');
    const ctaCount = this.countCTAs($);
    const links = this.countLinks($, url);
    const viewport = $('meta[name="viewport" i]').attr('content') ?? '';

    const lines = this.getTextLines($);
    const text = lines.join(' ');
    const words = this.getWords(text);
    const keywordUsage = keywords.filter(k => k.trim()).map((keyword): KeywordUsage => ({
      keyword,
      count: this.countKeyword(text, keyword),
      inH1: this.countKeyword(h1, keyword) > 0,
      inTitle: this.countKeyword(title, keyword) > 0,
    }));
    const keywordWords = keywordUsage.reduce((sum, k) => sum + k.count * this.getWords(k.keyword).length, 0);

    return {
      metrics: {
        headingStructure: this.checkHeadingStructure($),
        hasH1: $('h1').length > 0,
        h1Count: $('h1').length,
        keywordDensity: words.length ? round1((keywordWords / words.length) * 100) : 0,
        wordCount: words.length,
        hasImages: $('img').length > 0,
        imagesWithAlt: $('img[alt]').length,
        totalImages: $('img').length,
        hasForm: $('form').length > 0,
        hasCTA: ctaCount > 0,
        ctaCount,
        internalLinks: links.internal,
        externalLinks: links.external,
        readabilityScore: this.calculateReadability(lines),
        hasMobileViewport: /width\s*=\s*device-width/i.test(viewport),
      },
      keywordUsage,
    };
  }

  /**
   * Get the page's text, one entry per block, so that words in neighboring
   * elements such as <li>a</li><li>b</li> do not run together
   */
  private getTextLines($: cheerio.CheerioAPI): string[] {
    const body = $('body').clone();
    body.find('script, style, noscript, template, svg, iframe').remove();
    body.find(BLOCK_ELEMENTS).before('\n').after('\n');
    return body
      .text()
      .split('\n')
      .map(line => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  private getWords(text: string): string[] {
    return text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word));
  }

  /** Count whole-word matches, ignoring case and extra spaces. */
  private countKeyword(text: string, keyword: string): number {
    const pattern = keyword
      .trim()
      .split(/\s+/)
      .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+');
    return (text.match(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'giu')) ?? []).length;
  }

  /** Count distinct calls to action, so a button repeated down the page counts once. */
  private countCTAs($: cheerio.CheerioAPI): number {
    const found = new Set<string>();
    const add = (el: Parameters<typeof $>[0]) => {
      const node = $(el);
      const label = (node.text().trim() || node.attr('value') || node.attr('aria-label') || '').toLowerCase();
      found.add(node.attr('href') || label.replace(/\s+/g, ' ') || 'submit');
    };

    $(CTA_SELECTOR).each((_, el) => add(el));
    $('button, .button, [role="button"], a[class*="btn"], a[class*="button"]').each((_, el) => {
      const label = $(el).text() || $(el).attr('value') || $(el).attr('aria-label') || '';
      if (CTA_TEXT.test(label)) add(el);
    });
    return found.size;
  }

  private countLinks($: cheerio.CheerioAPI, baseUrl: string): { internal: number; external: number } {
    const site = (hostname: string) => hostname.replace(/^www\./, '');
    const ownSite = site(new URL(baseUrl).hostname);
    const counts = { internal: 0, external: 0 };

    $('a[href]').each((_, el) => {
      const href = $(el).attr('href')!.trim();
      if (!href || href.startsWith('#') || !URL.canParse(href, baseUrl)) return;
      const link = new URL(href, baseUrl);
      if (!/^https?:$/.test(link.protocol)) return;
      if (site(link.hostname) === ownSite) counts.internal++;
      else counts.external++;
    });
    return counts;
  }

  private checkHeadingStructure($: cheerio.CheerioAPI): boolean {
    // Check if headings follow proper hierarchy (h1 -> h2 -> h3, etc.)
    const headings = $('h1, h2, h3, h4, h5, h6')
      .map((_, el) => parseInt(el.tagName[1]))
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

  /**
   * Calculate a simple readability score (Flesch Reading Ease approximation)
   */
  private calculateReadability(lines: string[]): number {
    // A block such as a heading or list item ends a sentence even with no full stop
    const sentences = lines
      .flatMap(line => line.split(/[.!?]+(?=\s|$)/))
      .filter(sentence => this.getWords(sentence).length > 0);
    const words = sentences.flatMap(sentence => this.getWords(sentence));
    if (words.length === 0) return 0;

    const syllables = words.reduce((count, word) => count + this.countSyllables(word), 0);
    const score = 206.835 - 1.015 * (words.length / sentences.length) - 84.6 * (syllables / words.length);

    // Keep within 0-100, where higher is easier to read
    return round1(Math.max(0, Math.min(100, score)));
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
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
