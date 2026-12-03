import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordPrismaOperation, withDatabaseDiagnostics } from '../lib/database-diagnostics';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('database request diagnostics', () => {
  it('reports per-request operation counts, slow operations, and connection errors without query data', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const request = withDatabaseDiagnostics('api.test', async () => {
      recordPrismaOperation('Order', 'findMany', 12);
      recordPrismaOperation('Order', 'findMany', 300);
      recordPrismaOperation('Order', 'create', 5, 'P2024');
      return new Response(null, { status: 200 });
    });

    await expect(request()).resolves.toMatchObject({ status: 200 });
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining('route=api.test durationMs='),
    );
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining('prismaModelOperationCount=3 repeatedOperationCount=1 slowOperationCount=1 connectionErrorCount=1'),
    );
    expect(info).toHaveBeenCalledWith(expect.stringContaining('status=200'));
    expect(warn).toHaveBeenCalledWith(
      '[slow Prisma operation] route=api.test operation=Order.findMany durationMs=300',
    );
    expect(error).toHaveBeenCalledWith(
      '[Prisma connection error] route=api.test operation=Order.create code=P2024',
    );
  });
});
