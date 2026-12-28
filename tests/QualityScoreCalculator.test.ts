import { QualityScoreCalculator } from '../src/analyzers/QualityScoreCalculator';
import { goodContent, goodPage } from './fixtures';

const calc = new QualityScoreCalculator();

describe('performance score', () => {
  it('is 100 when every metric is within the good limit', () => {
    expect(calc.calculatePerformanceScore(goodPage)).toBe(100);
  });

  it('is 0 when every metric is at the poor limit', () => {
    expect(
      calc.calculatePerformanceScore({
        ...goodPage,
        largestContentfulPaint: 4000,
        firstContentfulPaint: 3000,
        cumulativeLayoutShift: 0.25,
        totalBlockingTime: 600,
        timeToInteractive: 7300,
      })
    ).toBe(0);
  });

  it('scales between the limits, using 200-600ms for blocking time', () => {
    // LCP has 30% of the weight and sits halfway, so it costs 15 points
    expect(calc.calculatePerformanceScore({ ...goodPage, largestContentfulPaint: 3250 })).toBe(85);
    // TBT has 20% of the weight and sits halfway, so it costs 10 points
    expect(calc.calculatePerformanceScore({ ...goodPage, totalBlockingTime: 400 })).toBe(90);
  });

  it('leaves out missing metrics instead of counting them as perfect', () => {
    const slow = { ...goodPage, largestContentfulPaint: 4000 };
    expect(calc.calculatePerformanceScore(slow)).toBe(70);
    // Without TTI, the lost 30 points are out of 85
    expect(calc.calculatePerformanceScore({ ...slow, timeToInteractive: null })).toBe(65);
  });

  it('refuses to score a page with no metrics', () => {
    expect(() =>
      calc.calculatePerformanceScore({
        ...goodPage,
        largestContentfulPaint: null,
        firstContentfulPaint: null,
        cumulativeLayoutShift: null,
        totalBlockingTime: null,
        timeToInteractive: null,
      })
    ).toThrow('no performance metrics');
  });
});

describe('content score', () => {
  it.each([
    ['a good page', {}, 100],
    ['no H1', { hasH1: false, h1Count: 0 }, 80],
    ['several H1s', { h1Count: 2 }, 90],
    ['poor heading order', { headingStructure: false }, 90],
    ['under 300 words', { wordCount: 299 }, 85],
    ['300 to 499 words', { wordCount: 300 }, 92],
    ['no call to action', { hasCTA: false, ctaCount: 0 }, 75],
    ['five calls to action', { ctaCount: 5 }, 100],
    ['six calls to action', { ctaCount: 6 }, 90],
    ['most images without alt text', { imagesWithAlt: 0 }, 88],
    ['hard to read', { readabilityScore: 49 }, 92],
    ['a form making up for short text', { hasForm: true, wordCount: 400 }, 97],
    ['a form on a good page, capped at 100', { hasForm: true }, 100],
  ])('%s', (_name, change, expected) => {
    expect(calc.calculateContentScore({ ...goodContent, ...change })).toBe(expected);
  });
});

describe('technical score', () => {
  it.each([
    [95, 100],
    [89, 95],
    [69, 90],
    [49, 80],
  ])('with mobile score %i is %i', (mobileScore, expected) => {
    expect(calc.calculateTechnicalScore({ ...goodPage, mobileScore })).toBe(expected);
  });

  it('takes off points for no HTTPS and no mobile viewport', () => {
    expect(calc.calculateTechnicalScore({ ...goodPage, hasHttps: false })).toBe(70);
    expect(
      calc.calculateTechnicalScore({ ...goodPage, contentQuality: { ...goodContent, hasMobileViewport: false } })
    ).toBe(80);
  });
});

describe('overall score', () => {
  it('weights performance 25, content 35, technical 20 and mobile 20', () => {
    const none = { performanceScore: 0, contentScore: 0, technicalScore: 0, mobileScore: 0 };
    expect(calc.calculateOverallScore({ ...none, performanceScore: 100 })).toBe(25);
    expect(calc.calculateOverallScore({ ...none, contentScore: 100 })).toBe(35);
    expect(calc.calculateOverallScore({ ...none, technicalScore: 100 })).toBe(20);
    expect(calc.calculateOverallScore({ ...none, mobileScore: 100 })).toBe(20);
  });

  it.each([
    [90, 'Excellent'],
    [89, 'Good'],
    [75, 'Good'],
    [60, 'Average'],
    [40, 'Below Average'],
    [39, 'Poor'],
  ])('%i is rated %s', (score, rating) => {
    expect(calc.getQualityRating(score)).toBe(rating);
  });
});
