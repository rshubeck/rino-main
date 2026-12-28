import axios, { InternalAxiosRequestConfig } from 'axios';
import { ContentAnalyzer } from '../src/analyzers/ContentAnalyzer';

const analyzer = new ContentAnalyzer();
const read = (body: string, keywords: string[] = [], head = '') =>
  analyzer.analyzeHtml(`<html><head>${head}</head><body>${body}</body></html>`, 'https://www.example.com/page', keywords);
const metrics = (body: string, head = '') => read(body, [], head).metrics;

describe('headings', () => {
  it('accepts levels that go down one at a time', () => {
    expect(metrics('<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2>').headingStructure).toBe(true);
  });

  it.each([
    ['skipped level', '<h1>a</h1><h3>b</h3>'],
    ['no H1 first', '<h2>a</h2><h1>b</h1>'],
    ['no headings', '<p>a</p>'],
  ])('rejects %s', (_name, html) => {
    expect(metrics(html).headingStructure).toBe(false);
  });
});

describe('text', () => {
  it('counts words in neighboring blocks separately and ignores scripts', () => {
    expect(metrics('<ul><li>one</li><li>two</li></ul><p>three<br>four</p><script>var x = 1</script>').wordCount).toBe(4);
  });

  it('does not split words that have inline formatting', () => {
    expect(metrics('<p>un<b>believ</b>able</p>').wordCount).toBe(1);
  });

  it('scores simple text as easier to read than complex text', () => {
    const simple = metrics('<p>The cat sat. The dog ran. We had fun.</p>').readabilityScore;
    const complex = metrics(
      '<p>Notwithstanding jurisdictional considerations, comprehensive representation necessitates extraordinary organizational capabilities.</p>'
    ).readabilityScore;
    expect(simple).toBeGreaterThan(90);
    expect(complex).toBe(0);
  });

  it('scores an empty page as 0', () => {
    expect(metrics('')).toMatchObject({ readabilityScore: 0, wordCount: 0 });
  });
});

describe('calls to action', () => {
  it('counts an element that matches several rules once', () => {
    expect(metrics('<button type="submit" class="btn call-to-action">Get started</button>').ctaCount).toBe(1);
  });

  it('counts the same link repeated down the page once', () => {
    const call = '<a href="tel:+15705550100">Call now</a>';
    expect(metrics(`${call}<p>x</p>${call}`).ctaCount).toBe(1);
  });

  it('counts different actions separately', () => {
    expect(
      metrics('<a href="tel:+15705550100">Call</a><a class="btn" href="/book">Book</a><input type="submit" value="Send">').ctaCount
    ).toBe(3);
  });

  it('matches whole words only', () => {
    expect(metrics('<button>Reorder columns</button>')).toMatchObject({ hasCTA: false, ctaCount: 0 });
    expect(metrics('<button>Order now</button>')).toMatchObject({ hasCTA: true, ctaCount: 1 });
  });
});

it('sorts links into internal and external', () => {
  expect(
    metrics(`
      <a href="/a">1</a><a href="b.html">2</a><a href="https://example.com/c">3</a>
      <a href="//cdn.other.com/d">4</a><a href="https://other.com/?ref=example.com">5</a>
      <a href="#top">-</a><a href="mailto:a@example.com">-</a><a href="tel:1">-</a>`)
  ).toMatchObject({ internalLinks: 3, externalLinks: 2 });
});

it('counts images that have alt text', () => {
  expect(metrics('<img src="a" alt="A"><img src="b">')).toMatchObject({ totalImages: 2, imagesWithAlt: 1 });
});

it('finds the mobile viewport tag', () => {
  expect(metrics('', '<meta name="viewport" content="width=device-width, initial-scale=1">').hasMobileViewport).toBe(true);
  expect(metrics('', '<meta name="viewport" content="width=1024">').hasMobileViewport).toBe(false);
  expect(metrics('').hasMobileViewport).toBe(false);
});

describe('keywords', () => {
  it('counts whole phrases and says where they appear', () => {
    const result = read(
      '<h1>DUI Lawyer</h1><p>Our dui\n lawyer helps. Lawyers care.</p>',
      ['dui lawyer', 'bankruptcy'],
      '<title>DUI Lawyer in Town</title>'
    );
    expect(result.keywordUsage).toEqual([
      { keyword: 'dui lawyer', count: 2, inH1: true, inTitle: true },
      { keyword: 'bankruptcy', count: 0, inH1: false, inTitle: false },
    ]);
    expect(result.metrics.keywordDensity).toBe(50); // 4 of 8 words
  });

  it('treats special characters as plain text', () => {
    expect(read('<p>We teach C++ (basic).</p>', ['c++', '(basic)', '']).keywordUsage.map(k => k.count)).toEqual([1, 1]);
  });
});

describe('fetching', () => {
  const original = axios.defaults.adapter;
  afterEach(() => {
    axios.defaults.adapter = original;
  });
  const respond = (data: string, contentType: string) => {
    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({
      data, status: 200, statusText: 'OK', headers: { 'content-type': contentType }, config,
    });
  };

  it('analyzes the page it fetched', async () => {
    respond('<h1>Hi</h1>', 'text/html; charset=utf-8');
    expect((await analyzer.analyze('https://example.com')).metrics.h1Count).toBe(1);
  });

  it('refuses something that is not a web page', async () => {
    respond('%PDF', 'application/pdf');
    await expect(analyzer.analyze('https://example.com/a.pdf')).rejects.toThrow('got application/pdf');
  });
});
