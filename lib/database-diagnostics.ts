import { AsyncLocalStorage } from 'node:async_hooks';

interface DatabaseRequestDiagnostics {
  label: string;
  startedAt: number;
  operations: Map<string, number>;
  operationCount: number;
  slowOperationCount: number;
  connectionErrorCount: number;
  repeatedOperationCount: number;
}

const processForDiagnostics = process as NodeJS.Process & {
  __orlinaDatabaseRequestStorage?: AsyncLocalStorage<DatabaseRequestDiagnostics>;
};
const requestDiagnostics = processForDiagnostics.__orlinaDatabaseRequestStorage
  ?? (processForDiagnostics.__orlinaDatabaseRequestStorage = new AsyncLocalStorage<DatabaseRequestDiagnostics>());
const slowOperationThresholdMs = 250;

export function withDatabaseDiagnostics<Args extends unknown[], Result>(
  label: string,
  handler: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  return (...args) => {
    if (process.env.NODE_ENV !== 'development') return handler(...args);

    const diagnostics: DatabaseRequestDiagnostics = {
      label,
      startedAt: Date.now(),
      operations: new Map(),
      operationCount: 0,
      slowOperationCount: 0,
      connectionErrorCount: 0,
      repeatedOperationCount: 0,
    };

    return requestDiagnostics.run(diagnostics, async () => {
      let statusCode: number | undefined;
      try {
        const result = await handler(...args);
        if (result instanceof Response) statusCode = result.status;
        return result;
      } finally {
        const status = statusCode === undefined ? '' : ` status=${statusCode}`;
        console.info(
          `[database request] route=${diagnostics.label} durationMs=${Date.now() - diagnostics.startedAt}` +
          ` prismaModelOperationCount=${diagnostics.operationCount}` +
          ` repeatedOperationCount=${diagnostics.repeatedOperationCount}` +
          ` slowOperationCount=${diagnostics.slowOperationCount}` +
          ` connectionErrorCount=${diagnostics.connectionErrorCount}${status}`,
        );
      }
    });
  };
}

export function recordPrismaOperation(
  model: string,
  operation: string,
  durationMs: number,
  errorCode?: string,
) {
  const diagnostics = requestDiagnostics.getStore();
  if (!diagnostics) return;

  diagnostics.operationCount += 1;
  const operationKind = `${model}.${operation}`;
  const previousCount = diagnostics.operations.get(operationKind) ?? 0;
  if (previousCount > 0) diagnostics.repeatedOperationCount += 1;
  diagnostics.operations.set(operationKind, previousCount + 1);

  if (durationMs >= slowOperationThresholdMs) {
    diagnostics.slowOperationCount += 1;
    console.warn(`[slow Prisma operation] route=${diagnostics.label} operation=${operationKind} durationMs=${durationMs}`);
  }

  if (errorCode === 'P2024' || /^P10\d+$/u.test(errorCode ?? '')) {
    diagnostics.connectionErrorCount += 1;
    console.error(`[Prisma connection error] route=${diagnostics.label} operation=${operationKind} code=${errorCode}`);
  }
}
