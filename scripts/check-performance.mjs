import assert from 'node:assert/strict';

// Compare medians to tolerate a single noisy run. Timing is advisory.
export function checkBudgets(runs, budget) {
  assert.equal(runs.length, 3);
  const failures = [];
  const median = values => values.sort((a,b) => a-b)[1];
  const totals = runs.map(() => ({ pg: 0, http: 0, queries: 0, connections: 0, requests: 0 }));
  for (const run of runs) assert.deepEqual(Object.keys(run).sort(), Object.keys(budget.operations).sort());
  for (const [name, limits] of Object.entries(budget.operations)) {
    const read = metric => median(runs.map((run,i) => {
      const value = run[name][metric];
      assert(Number.isSafeInteger(value) && value >= 0, name + ' invalid ' + metric);
      if (metric in totals[i]) totals[i][metric] += value;
      return value;
    }));
    for (const metric of ['requests', 'hits', 'queries', 'pg', 'http', 'connections']) {
      const measured = read(metric);
      const baseline = limits[metric];
      assert(Number.isSafeInteger(baseline));
      // Allow one local login frame sequence on cold routes, never on cache hits.
      const allowance = metric === 'pg' && baseline ? Math.max(768, Math.ceil(baseline * 0.05))
        : metric === 'http' ? Math.max(128, Math.ceil(baseline * 0.05))
        : metric === 'connections' && limits.queries ? 1 : 0;
      if (metric === 'hits' ? measured < baseline : measured > baseline + allowance) {
        failures.push(name + ' ' + metric + ' measured ' + measured + ', reference ' + baseline);
      }
    }
  }
  const connections = median(totals.map(t => t.connections));
  if (connections > budget.connections + 1) failures.push('session churn ' + connections);
  console.table(totals);
  assert.deepEqual(failures, [], 'Resource regressions\n' + failures.join('\n'));
}
