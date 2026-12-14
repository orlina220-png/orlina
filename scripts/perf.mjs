// Run against the staged Pages + Worker pair in a clean, disposable checkout.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { checkBudgets } from './check-performance.mjs';
import { seed } from './perf-fixture.mjs';

const host = '127.0.0.1';
const target = new URL(process.env.PERF_DATABASE_URL);
assert.equal(target.protocol, 'postgresql:');
assert.equal(target.hostname, host);
assert.equal(target.pathname, '/postgres');
assert(!target.search && !target.hash && !process.env.PGHOSTADDR);
assert(!fs.readdirSync('.').some(f => /^\.(env|dev\.vars)(\.|$)/.test(f)), 'Use a clean fixture checkout');
assert(fs.existsSync('.pages-dist/_worker.js'));
const admin = new pg.Client({ connectionString: target.href, connectionTimeoutMillis: 5000 });
fs.mkdirSync('outputs', { recursive: true });
const dir = fs.mkdtempSync('outputs/perf-');
const vars = '.dev.vars';
const runs = [];

async function trial(index) {
  const db = 'orlina_perf_' + randomUUID().replaceAll('-', '');
  const direct = new URL('/' + db, target);
  const password = randomUUID();
  const cron = randomUUID();
  const results = {};
  let worker, config;
  const sockets = new Set();
  let bytes = 0, sessions = 0;
  // Count all Postgres server frames, including connection setup, without retaining contents.
  const proxy = net.createServer(socket => {
    const server = net.connect(Number(target.port || 5432), host);
    sockets.add(socket);
    sessions++;
    socket.on('error', () => server.destroy()).on('close', () => {
      sockets.delete(socket);
      server.destroy();
    });
    server.on('error', () => socket.destroy()).on('close', () => socket.destroy());
    server.on('data', part => { bytes += part.length; });
    socket.pipe(server).pipe(socket);
  });
  await admin.query('CREATE DATABASE ' + db);
  try {
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], {
      env: { ...process.env, DATABASE_URL: direct.href, DIRECT_URL: direct.href }, stdio: 'inherit',
    });
    const client = new pg.Client(direct.href);
    await client.connect();
    try { await seed(client, password); } finally { await client.end(); }
    proxy.listen(0, host);
    await once(proxy, 'listening');
    const metered = new URL(direct);
    metered.port = String(proxy.address().port);
    config = Object.entries({ DATABASE_URL: metered.href, AUTH_SECRET: randomUUID(), CRON_SECRET: cron,
      ORLINA_PERF_SAMPLE_RATE: '1' }).map(([k,v]) => k + '=' + JSON.stringify(v)).join('\n');
    fs.writeFileSync(vars, config, { flag: 'wx', mode: 0o600 });
    const port = String(58770 + index);
    const origin = 'http://' + host + ':' + port;
    const logs = [];
    // Invoke the CLI directly so shutdown closes the local runtime and all its bindings.
    worker = spawn(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'pages', 'dev',
      '--config', 'wrangler.jsonc', '--config', 'wrangler.backend.jsonc', '--ip', host, '--port', port,
      '--persist-to', dir + '/' + index, '--show-interactive-dev-session=false'],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, NO_COLOR: '1', WRANGLER_SEND_METRICS: 'false' } });
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Wrangler startup timeout')), 60000);
      worker.once('exit', code => { clearTimeout(timer); reject(Error('Wrangler exited ' + code)); });
      for (const input of [worker.stdout, worker.stderr]) {
        createInterface({ input }).on('line', line => {
          if (line.includes('Ready on') && line.includes(origin)) { clearTimeout(timer); resolve(); }
          const start = line.indexOf('{"event":"orlina_request_performance"');
          if (start >= 0) logs.push(JSON.parse(line.slice(start, line.lastIndexOf('}') + 1)));
        });
      }
    });
    await ready;
    const post = (body, headers = {}) => ({ method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    async function measure(key, path, options = {}, count = 1) {
      const before = { bytes, sessions, start: performance.now() };
      const replies = await Promise.all(Array.from({length:count}, async () => {
        const res = await fetch(origin + path, { ...options, redirect: 'manual', signal: AbortSignal.timeout(30000) });
        const body = await res.text();
        assert.equal(res.status, 200, key + ' HTTP ' + res.status);
        return { body, headers: res.headers, hit: res.headers.get('x-orlina-edge-cache') === 'HIT' };
      }));
      const ms = Math.round(performance.now() - before.start);
      const hits = replies.filter(r => r.hit).length;
      for (let i = 0; logs.length < count - hits && i < 100; i++) await wait(20);
      assert.equal(logs.length, count - hits, key + ' missing or extra telemetry');
      const queries = logs.splice(0).reduce((n, row) => n + row.queries, 0);
      results[key] = { requests: count, hits, queries, pg: bytes - before.bytes, connections: sessions - before.sessions,
        http: replies.reduce((n, r) => n + Buffer.byteLength(r.body), 0), ms };
      return replies[0];
    }
    for (const [label, path] of Object.entries({ home: '/', shop: '/shop', product: '/product/bag-1',
      search: '/api/search?q=Bag', filter: '/api/shop/products?category=cat1&limit=24', offers: '/api/offers' })) {
      const first = await measure(label, path);
      if (label === 'filter') {
        const rows = JSON.parse(first.body);
        assert.equal(rows.total, 194);
        assert.deepEqual(rows.products.map(p => p.slug), Array.from({ length: 24 }, (_, i) => 'bag-' + (1 + i * 6)));
      }
      await measure(label + 'Warm', path);
    }
    await measure('checkout', '/checkout');
    await measure('emptyQueue', '/api/internal/whatsapp/jobs', { headers: { authorization: 'Bearer ' + cron } });
    const auth = await measure('login', '/api/admin/auth/login', post({ username: 'bench@example.test', password }));
    const cookie = auth.headers.getSetCookie().find(x => x.startsWith('orlina_admin_session=')).split(';')[0];
    for (const [label, route] of Object.entries({ overview: '/admin', orders: '/admin/orders', products: '/admin/products',
      catalog: '/api/admin/products/list', adminOffers: '/admin/offers', picker: '/api/admin/offers/products',
      notifications: '/api/admin/notifications?summary=1' })) {
      await measure(label, route, { headers: { cookie } });
    }
    // Deliberately bypass application tags in this disposable DB. An order below
    // must invalidate the stale public projection, including both edge and DO layers.
    const writer = new pg.Client(direct.href);
    await writer.connect();
    try { await writer.query(`UPDATE "Product" SET "nameEn"='Changed fixture' WHERE slug='bag-1'`); }
    finally { await writer.end(); }
    const stale = await measure('directEdit', '/product/bag-1');
    assert(stale.hit && !stale.body.includes('Changed fixture'));
    const items = [{colorVariantId: 'v' + '1'.padStart(24, '0'), quantity: 1}];
    await measure('cart', '/api/cart/quote', post({ items }));
    const order = post({ items, fullName: 'Synthetic Buyer', primaryPhone: '01012345678', governorateCode: 'bench1',
      city: 'Test City', streetAddress: 'Example test address', buildingDetails: 'Unit 2', expectedSubtotal: 300,
      paymentMethod: 'COD', idempotencyKey: randomUUID() });
    const receipt = JSON.parse((await measure('order', '/api/orders/create', order)).body);
    const replay = JSON.parse((await measure('replay', '/api/orders/create', order)).body);
    assert.equal(receipt.orderNumber, replay.orderNumber);
    const tracking = await measure('track', '/track?order=' + receipt.orderNumber + '&token=' + receipt.trackingToken);
    assert(tracking.body.includes('Synthetic Buyer'));
    const changed = await measure('invalidated', '/product/bag-1');
    assert(!changed.hit && results.invalidated.queries > 0 && changed.body.includes('Changed fixture'));
    // Keep these functional probes outside the comparable sequence.
    const sorted = JSON.parse((await measure('swatch', '/api/shop/products?sort=best_selling&color=%23000001&limit=2')).body);
    assert.equal(sorted.products[0].slug, 'bag-1');
    assert(sorted.products.every(p => p.colorVariants.some(v => v.colorHex === '#000001')));
    const sale = JSON.parse((await measure('sale', '/api/shop/products?filter=sale&offset=24')).body);
    assert.equal(sale.total, 360);
    assert.equal(sale.products[0].slug, 'bag-25');
    const fresh = JSON.parse((await measure('new', '/api/shop/products?filter=new&offset=10')).body);
    assert.deepEqual(fresh.products.map(p => p.slug), ['bag-11', 'bag-12']);
    await wait(6100);
    assert.equal(sockets.size, 0);
    await measure('concurrent', '/checkout', {}, 8);
    assert(sockets.size > 0 && sockets.size <= 4);
    for (const socket of sockets) socket.destroy();
    await wait(600);
    await measure('recovery', '/checkout');
    assert(results.recovery.connections > 0);
    console.table(results);
    fs.writeFileSync(dir + '/trial-' + index + '.json', JSON.stringify(results, null, 2));
    runs.push(results);
  } finally {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const stopped = once(worker, 'exit');
      worker.kill();
      await stopped;
    }
    for (const socket of sockets) socket.destroy();
    proxy.close();
    if (config && fs.existsSync(vars) && fs.readFileSync(vars, 'utf8') === config) fs.unlinkSync(vars);
    // Only the fresh name generated above, never an input database.
    await admin.query('DROP DATABASE ' + db);
  }
}

await admin.connect();
try {
  for (let i = 0; i < 3; i++) await trial(i);
} finally { await admin.end(); }
console.log('Measurements in', dir);
checkBudgets(runs, JSON.parse(fs.readFileSync(new URL('./performance-baseline.json', import.meta.url))));
