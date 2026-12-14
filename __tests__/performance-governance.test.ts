import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkBudgets } from '../scripts/check-performance.mjs';
import { measureResponse, sampleRequest } from '../cloudflare/performance.mjs';

afterEach(() => { vi.restoreAllMocks(); });

describe('resource governance', () => {
  it('allows one outlier and rejects a repeated query, traffic, connection or cache regression', () => {
    vi.spyOn(console, 'table').mockImplementation(() => {});
    const row = { requests: 1, hits: 1, queries: 0, pg: 0, connections: 0, http: 1000, ms: 50 };
    const budget = { connections: 0, operations: { repeat: row } };
    const normal = { repeat: row };
    for (const delta of [{ queries: 1 }, { pg: 1 }, { http: 2000 }, { connections: 1 }, { requests: 2 }, { hits: 0 }]) {
      const bad = { repeat: { ...row, ...delta } };
      expect(() => checkBudgets([bad, normal, normal], budget)).not.toThrow();
      expect(() => checkBudgets([normal, bad, bad], budget)).toThrow(/Resource regressions/);
    }
  });

  it('records aggregate operation data without paths, parameters, credentials, bodies or SQL', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const request = new Request('https://example.test/api/admin/orders/private-id?token=private-query',
      { headers: { authorization: 'Bearer private-key' } });
    const metrics = sampleRequest(request, { ORLINA_PERF_SAMPLE_RATE: '1' });
    metrics?.shapes.add('SELECT private-sql');
    const result = measureResponse(new Response('private-body'), metrics);
    expect(await result.text()).toBe('private-body');
    expect(log).toHaveBeenCalledTimes(1);
    const message = log.mock.calls[0][0];
    expect(message).not.toContain('private-');
    expect(JSON.parse(message)).toMatchObject({ requestId: expect.any(String), route: '/api/admin/*', responseBodyBytes: 12 });
  });
});
