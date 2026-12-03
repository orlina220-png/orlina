import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* Environment may already be supplied. */ }
const base = process.env.VERIFY_BASE_URL || 'http://localhost:3000';
const db = new PrismaClient();

try {
  const homeResponse = await fetch(base);
  assert.equal(homeResponse.status, 200);
  const home = await homeResponse.text();
  assert(home.includes('ORLINO'));
  assert(home.includes('aria-label="Orlina home"'));
  assert(!/\b(?:ORLIO|Orlio|orlio)\b/.test(home));
  console.log('PASS storefront: corrected Orlino branding');

  const loginPage = await fetch(`${base}/admin/login`).then((response) => response.text());
  assert(loginPage.includes('Welcome back.'));
  assert(loginPage.includes('admin-login-editorial'));
  assert(loginPage.includes('admin-login-input'));
  assert(loginPage.includes('orlina-logo.jpeg'));
  console.log('PASS sign-in page: campaign layout and official logo');

  const unauthenticated = await fetch(`${base}/admin`, { redirect: 'manual' });
  assert([303, 307, 308].includes(unauthenticated.status));
  assert(unauthenticated.headers.get('location')?.endsWith('/admin/login'));
  console.log('PASS unauthenticated dashboard still redirects to sign in');

  const login = await fetch(`${base}/api/admin/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: process.env.ADMIN_BOOTSTRAP_USERNAME || process.env.ADMIN_BOOTSTRAP_EMAIL, password: process.env.ADMIN_BOOTSTRAP_PASSWORD }),
  });
  assert.equal(login.status, 200, 'Existing local admin credentials must authenticate');
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert(cookie);
  console.log('PASS existing admin login');

  const [product, order] = await Promise.all([
    db.product.findFirst({ select: { id: true } }), db.order.findFirst({ select: { id: true } }),
  ]);
  const routes = ['/admin', '/admin/orders', '/admin/products', '/admin/products/new', '/admin/shipping', '/admin/payments', '/admin/content', '/admin/exports', '/admin/settings'];
  if (product) routes.push(`/admin/products/${product.id}/edit`);
  if (order) routes.push(`/admin/orders/${order.id}`, `/admin/orders/${order.id}/invoice`);
  for (const route of routes) {
    const response = await fetch(`${base}${route}`, { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(response.status, 200, `${route}: successful authenticated response`);
    const html = await response.text();
    assert(html.includes('admin-workspace'));
    assert(html.includes('admin-sidebar'));
    assert(html.includes('Orlina dashboard'));
    assert(html.includes('orlina-logo.jpeg'));
    assert(!html.includes('text-[#123658]'));
    console.log(`PASS ${route.replace(/\/[a-z0-9]{20,}/g, '/[id]')}: rose admin layout`);
  }
  for (const [route, destination] of [['/admin/inventory','/admin/products'],['/admin/notifications','/admin']]) {
    const response = await fetch(base + route, { headers: { Cookie: cookie }, redirect: 'manual' });
    assert([303,307,308].includes(response.status));
    assert(response.headers.get('location')?.endsWith(destination));
    console.log('PASS retired page redirects: ' + route);
  }
  const notifications = await fetch(`${base}/api/admin/notifications`, { headers: { Cookie: cookie } });
  assert.equal(notifications.status, 200);
  const data = await notifications.json();
  assert(Array.isArray(data.notifications));
  assert.equal(typeof data.unreadCount, 'number');
  console.log('PASS notification API response matches the header');
  console.log('Admin theme verification complete; catalog, orders, payments, and settings were not edited.');
} finally { await db.$disconnect(); }
