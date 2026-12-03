/**
 * Automated Verification Script for New User-Requested Enhancements:
 * 1. Style & Colors Elevation
 * 2. Admin Social Media Management (ON/OFF and URLs)
 * 3. Contact Page with Form, Mobile 01271188308, and Direct WhatsApp Chat
 * 4. Returns & Exchange Policy on Product Page and Checkout
 */

try { process.loadEnvFile('.env'); } catch { /* Environment may already be supplied. */ }

async function verifyNewFeatures() {
  const baseUrl = 'http://localhost:3005';
  console.log(`=== Testing New Features on ${baseUrl} ===\n`);

  let passed = 0;
  let failed = 0;

  function assert(condition, name, details = '') {
    if (condition) {
      console.log(`✓ PASS: ${name}`);
      passed++;
    } else {
      console.error(`✗ FAIL: ${name} — ${details}`);
      failed++;
    }
  }

  try {
    // 1. Verify Public Settings Endpoint
    console.log('--- Test 1: Public Settings Endpoint & Social Media Links ---');
    const settingsRes = await fetch(`${baseUrl}/api/settings`);
    assert(settingsRes.status === 200, 'Public settings API returns HTTP 200');
    const settings = await settingsRes.json();
    assert(settings.social_whatsapp_number === '01271188308', 'WhatsApp number is 01271188308', `Got: ${settings.social_whatsapp_number}`);
    assert(settings.social_whatsapp_enabled === 'true', 'WhatsApp channel is enabled by default');
    assert(settings.social_instagram_enabled === 'true', 'Instagram channel is enabled');
    assert(settings.concierge_phone === '01271188308', 'Concierge phone matches 01271188308');

    // 2. Verify Contact Page
    console.log('\n--- Test 2: Contact Page Content & Features ---');
    const contactRes = await fetch(`${baseUrl}/contact`);
    assert(contactRes.status === 200, 'Contact page returns HTTP 200');
    const contactHtml = await contactRes.text();
    assert(contactHtml.includes('01271188308'), 'Contact page prominently displays mobile number 01271188308');
    assert(contactHtml.includes('wa.me/201271188308'), 'Contact page contains direct WhatsApp button for 01271188308');
    assert(contactHtml.includes('Feedback') || contactHtml.includes('ملاحظات'), 'Contact page includes Feedback / Inquiry section');

    // 3. Verify Contact Form Submission API
    console.log('\n--- Test 3: Contact Form Submission API ---');
    // Valid submission
    const submitRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Amina Mansour',
        phone: '01271188308',
        email: 'amina@example.com',
        subject: 'Handbag Styling Consultation',
        message: 'I love the Royal Monogram Tote! Can you confirm if delivery to Zamalek is available tomorrow?',
      }),
    });
    assert(submitRes.status === 200, 'Contact inquiry submitted successfully via API');
    const submitData = await submitRes.json();
    assert(submitData.success === true, 'API returns success confirmation message');

    // Invalid phone rejection
    const invalidPhoneRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '12345',
        email: 'test@example.com',
        subject: 'Test',
        message: 'Short test message',
      }),
    });
    assert(invalidPhoneRes.status === 400, 'Contact API strictly validates Egyptian phone number');

    // 4. Verify Admin Social Media Management (ON/OFF Controls)
    console.log('\n--- Test 4: Admin Social Media Controls (ON/OFF) ---');
    // Login as Admin
    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: process.env.ADMIN_BOOTSTRAP_USERNAME,
        password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
      }),
    });
    const cookie = loginRes.headers.get('set-cookie')?.split(';')[0];
    assert(!!cookie, 'Admin session authenticated');

    // Admin updates social settings (Toggle TikTok off)
    const updateRes = await fetch(`${baseUrl}/api/admin/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        settings: {
          social_tiktok_enabled: 'false',
          social_whatsapp_number: '01271188308',
        },
      }),
    });
    assert(updateRes.status === 200, 'Admin can update social media settings');

    // Verify change is reflected in public settings
    const verifySettings = await fetch(`${baseUrl}/api/settings`).then(r => r.json());
    assert(verifySettings.social_tiktok_enabled === 'false', 'TikTok correctly disabled by Admin control');

    // Restore TikTok to true
    await fetch(`${baseUrl}/api/admin/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        settings: {
          social_tiktok_enabled: 'true',
        },
      }),
    });

    // 5. Verify Returns & Exchange Policy on Checkout Page
    console.log('\n--- Test 5: Returns & Exchange Policy on Checkout Page ---');
    const checkoutRes = await fetch(`${baseUrl}/checkout`);
    assert(checkoutRes.status === 200, 'Checkout page returns HTTP 200');
    const checkoutHtml = await checkoutRes.text();
    assert(
      checkoutHtml.includes('Inspection & 14-Day Returns') ||
      checkoutHtml.includes('ضمان المعاينة والاستبدال') ||
      checkoutHtml.includes('/returns'),
      'Checkout page displays Returns, Exchanges & Inspection Policy guarantee'
    );

    // 6. Verify Returns & Exchange Policy on Product Detail Page
    console.log('\n--- Test 6: Returns & Exchange Policy on Product Page ---');
    // Get product list
    const prodsRes = await fetch(`${baseUrl}/api/admin/products`, { headers: { Cookie: cookie } });
    const prodsData = await prodsRes.json();
    const firstProduct = prodsData.products[0];
    if (firstProduct) {
      const prodRes = await fetch(`${baseUrl}/product/${firstProduct.slug}`);
      assert(prodRes.status === 200, `Product page (${firstProduct.slug}) returns HTTP 200`);
      const prodHtml = await prodRes.text();
      assert(
        prodHtml.includes('Returns, Exchanges & Inspection Policy') ||
        prodHtml.includes('سياسة الاستبدال والاسترجاع والمعاينة') ||
        prodHtml.includes('/returns'),
        'Product page includes dedicated Returns & Exchange Policy section'
      );
    }

    // 7. Verify Notification Created for Admin
    console.log('\n--- Test 7: In-Dashboard Notification Created for Contact Message ---');
    const notifsRes = await fetch(`${baseUrl}/api/admin/notifications`, { headers: { Cookie: cookie } });
    const notifsData = await notifsRes.json();
    const inquiryNotif = notifsData.notifications.find(n => n.type === 'CONTACT_INQUIRY');
    assert(!!inquiryNotif, 'Admin dashboard received high-priority notification for contact inquiry', inquiryNotif?.titleEn);

    console.log('\n=========================================');
    console.log(`FEATURE TEST RESULT: ${passed} PASSED, ${failed} FAILED`);
    console.log('=========================================');

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
}

verifyNewFeatures();
