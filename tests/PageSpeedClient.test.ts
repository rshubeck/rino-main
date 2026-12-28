import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { PageSpeedClient } from '../src/clients/PageSpeedClient';
import { pageSpeedResponse } from './fixtures';

const client = new PageSpeedClient({ apiKey: 'test-key' });
const original = axios.defaults.adapter;
afterEach(() => {
  axios.defaults.adapter = original;
});

const respond = (data: unknown) => {
  const requests: string[] = [];
  axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    requests.push(axios.getUri(config));
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  return requests;
};

it('sends the request in the format the API documents', async () => {
  const requests = respond(pageSpeedResponse());
  await client.analyze('https://example.com/a?b=c', 'desktop');
  const sent = new URL(requests[0]);
  expect(sent.origin + sent.pathname).toBe('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  expect(sent.searchParams.get('url')).toBe('https://example.com/a?b=c');
  expect(sent.searchParams.get('strategy')).toBe('desktop');
  expect(sent.searchParams.getAll('category')).toEqual(['performance', 'accessibility']);
});

it("passes on the API's error message without leaking the key", async () => {
  axios.defaults.adapter = async config => {
    throw new AxiosError('Request failed', 'ERR', config, null, {
      data: { error: { message: 'API key not valid.' } }, status: 400, statusText: '', headers: {}, config,
    });
  };
  const error = await client.analyze('https://example.com').catch((e: Error) => e as Error);
  expect((error as Error).message).toBe('PageSpeed API error: API key not valid.');
  expect((error as Error).cause).toBeUndefined();
});

it('fails when Lighthouse could not load the page', async () => {
  const response = pageSpeedResponse();
  response.lighthouseResult.runtimeError = { code: 'NO_FCP', message: 'The page did not paint any content.' };
  respond(response);
  await expect(client.analyze('https://example.com')).rejects.toThrow('did not paint any content');
});

it('reports missing metrics and scores as missing, not as perfect', () => {
  const response = pageSpeedResponse();
  delete response.lighthouseResult.audits.interactive;
  expect(client.extractLabMetrics(response)).toMatchObject({ timeToInteractive: null, cumulativeLayoutShift: 0 });
  response.lighthouseResult.categories.performance = { score: null };
  expect(() => client.extractPerformanceScore(response)).toThrow('no performance score');
});

it('lists failed Lighthouse 13 insights as plain text', () => {
  expect(client.extractInsights(pageSpeedResponse())).toEqual([
    {
      id: 'render-blocking-insight',
      title: 'Render blocking requests',
      description: 'Requests are blocking LCP.',
      displayValue: 'Est savings of 300 ms',
    },
  ]);
});
