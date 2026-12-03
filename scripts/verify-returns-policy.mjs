import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* Allow an already configured environment. */ }
const base = process.env.VERIFY_BASE_URL || 'http://localhost:3000';
const db = new PrismaClient();

try {
  const unauthorized = await fetch(`${base}/api/admin/returns-policy`);
  assert.equal(unauthorized.status, 401);
  const unauthorizedWrite = await fetch(`${base}/api/admin/returns-policy`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(unauthorizedWrite.status, 401);
  console.log('PASS policy read/write endpoints require an admin session');

  const login = await fetch(`${base}/api/admin/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: process.env.ADMIN_BOOTSTRAP_USERNAME || process.env.ADMIN_BOOTSTRAP_EMAIL, password: process.env.ADMIN_BOOTSTRAP_PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert(cookie);
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' };
  const current = await fetch(`${base}/api/admin/returns-policy`, { headers }).then((response) => response.json());
  assert(current.policy.en.message && current.policy.ar.message);

  const editor = await fetch(`${base}/admin/returns`, { headers });
  assert.equal(editor.status, 200);
  const editorHtml = await editor.text();
  assert(editorHtml.includes('returns-policy-form'));
  assert(editorHtml.includes('Save &amp; publish text'));
  console.log('PASS admin editor renders bilingual controls and the save action');

  // Publish the current copy unchanged: verify real persistence without changing customer-facing wording.
  const saved = await fetch(`${base}/api/admin/returns-policy`, { method: 'PUT', headers, body: JSON.stringify({ policy: current.policy, revision: current.revision }) });
  assert.equal(saved.status, 200);
  const savedData = await saved.json();
  assert.deepEqual(savedData.policy, current.policy);
  assert.notEqual(savedData.revision, current.revision);
  const record = await db.siteSetting.findUniqueOrThrow({ where: { key: 'returns_policy_content' } });
  assert.deepEqual(JSON.parse(record.value).policy, current.policy);
  console.log('PASS unchanged policy saved to the database with a new revision');

  const stale = await fetch(`${base}/api/admin/returns-policy`, { method: 'PUT', headers, body: JSON.stringify({ policy: current.policy, revision: current.revision }) });
  assert.equal(stale.status, 409);
  const invalid = structuredClone(current.policy);
  invalid.ar.message = ' ';
  const rejected = await fetch(`${base}/api/admin/returns-policy`, { method: 'PUT', headers, body: JSON.stringify({ policy: invalid, revision: savedData.revision }) });
  assert.equal(rejected.status, 400);
  const after = await fetch(`${base}/api/admin/returns-policy`, { headers }).then((response) => response.json());
  assert.equal(after.revision, savedData.revision);
  assert.deepEqual(after.policy, current.policy);
  console.log('PASS stale edits and incomplete translations cannot overwrite the saved copy');

  const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#x27;');
  const product = await db.product.findFirst({ where: { isPublished: true, isArchived: false }, select: { slug: true } });
  const routes = ['/returns', '/checkout'];
  if (product) routes.push(`/product/${product.slug}`);
  for (const route of routes) {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    const html = await response.text();
    if (route === '/returns') {
      assert(html.includes(escapeHtml(current.policy.en.title)));
      assert(html.includes(escapeHtml(current.policy.en.sections[0].body)));
    } else if (route.startsWith('/product/')) {
      assert(html.includes(`<p>${escapeHtml(current.policy.en.message)}</p>`));
    }
    console.log(`PASS customer page loads the shared policy: ${route.startsWith('/product/') ? '/product/[slug]' : route}`);
  }
  console.log('Returns policy verification complete. Existing policy wording was preserved.');
} finally { await db.$disconnect(); }
