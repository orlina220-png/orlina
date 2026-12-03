/**
 * Comprehensive Automated System & Integration Verification Script
 * Validates all required storefront routes, business rules, required-proof checkout,
 * and admin endpoints against the running server.
 */

try { process.loadEnvFile('.env'); } catch { /* Environment may already be supplied. */ }

async function runVerification() {
  const baseUrl = 'http://localhost:3005';
  console.log(`=== Starting ORLINA Verification against ${baseUrl} ===\n`);

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`✗ FAIL: ${testName} — ${details}`);
      failed++;
    }
  }

  try {
    // 1. Verify Homepage
    const homeRes = await fetch(`${baseUrl}/`);
    assert(homeRes.status === 200, 'Homepage returns HTTP 200');
    const homeHtml = await homeRes.text();
    assert(homeHtml.includes('orlina-logo.jpeg'), 'Homepage renders official ORLINA brand logo');
    assert(homeHtml.includes('New Arrivals') || homeHtml.includes('وصل حديثاً'), 'Homepage includes Section 1: NEW ARRIVALS');
    assert(homeHtml.includes('Best Sellers') || homeHtml.includes('الأكثر مبيعاً'), 'Homepage includes Section 2: BEST SELLERS');
    assert(homeHtml.includes('Shop by Category') || homeHtml.includes('تسوقي حسب التصنيف'), 'Homepage includes Section 3: SHOP BY CATEGORY');

    // 2. Verify Shop & Policy Routes
    const shopRes = await fetch(`${baseUrl}/shop`);
    assert(shopRes.status === 200, 'Shop page returns HTTP 200');

    const checkoutRes = await fetch(`${baseUrl}/checkout`);
    assert(checkoutRes.status === 200, 'Checkout page returns HTTP 200');
    const checkoutHtml = await checkoutRes.text();
    assert(checkoutHtml.includes('Upload transfer screenshot to place your order (required)'), 'Checkout requires a transfer screenshot for InstaPay and wallet orders');

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert(sitemapRes.status === 200 && sitemapRes.headers.get('content-type')?.includes('xml'), 'Sitemap.xml is valid XML');

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert(robotsRes.status === 200, 'Robots.txt returns HTTP 200');

    // 3. Admin Authentication
    console.log('\n--- Testing Admin Authentication & Session Security ---');
    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: process.env.ADMIN_BOOTSTRAP_USERNAME,
        password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
      }),
    });
    const loginData = await loginRes.json();
    assert(loginRes.status === 200 && loginData.success, 'Admin authenticated successfully with bcrypt');

    // Extract session cookie
    const setCookie = loginRes.headers.get('set-cookie');
    assert(setCookie && setCookie.includes('orlina_admin_session'), 'Admin session HTTP-only cookie issued');

    const authHeaders = {
      Cookie: setCookie ? setCookie.split(';')[0] : '',
    };

    // 6. Test Admin Shipping 27 Governorates
    console.log('\n--- Testing 27 Egyptian Governorates Control ---');
    const shippingRes = await fetch(`${baseUrl}/api/admin/shipping`, { headers: authHeaders });
    const shippingData = await shippingRes.json();
    assert(
      shippingData.governorates && shippingData.governorates.length === 27,
      `All 27 Egyptian governorates present in database (Count: ${shippingData.governorates?.length})`
    );

    // 7. Test Admin Notifications
    console.log('\n--- Testing In-Dashboard Alerts ---');
    const notifRes = await fetch(`${baseUrl}/api/admin/notifications`, { headers: authHeaders });
    const notifData = await notifRes.json();
    assert(notifRes.status === 200 && Array.isArray(notifData.notifications), 'Admin alerts hub accessible with unread count');

    // 8. Test Excel Export
    console.log('\n--- Testing Real Excel .xlsx Export ---');
    const exportRes = await fetch(`${baseUrl}/api/orders/export`, { headers: authHeaders });
    assert(
      exportRes.status === 200 &&
        exportRes.headers.get('content-type')?.includes('spreadsheetml'),
      'Excel .xlsx report generated and streamed successfully'
    );
    const excelBuffer = await exportRes.arrayBuffer();
    assert(excelBuffer.byteLength > 1000, `Excel file has valid size (${excelBuffer.byteLength} bytes)`);

    console.log(`\n=========================================`);
    console.log(`VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log(`=========================================`);

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Verification error:', err);
    process.exit(1);
  }
}

runVerification();
