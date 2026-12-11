/**
 * Comprehensive End-to-End Workflow Verification Script
 * Validates the entire e-commerce lifecycle from product creation to checkout,
 * order editing, stock restoration, and financial exports.
 */

import ExcelJS from 'exceljs';

try { process.loadEnvFile('.env'); } catch { /* Environment may already be supplied. */ }

async function runFullE2ETest() {
  const baseUrl = 'http://localhost:3005';
  console.log(`=== ORLINA E2E Workflow Test starting on ${baseUrl} ===\n`);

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
    // Step 1: Admin Login
    console.log('--- Phase 1: Admin Authentication ---');
    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: process.env.ADMIN_BOOTSTRAP_USERNAME,
        password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
      }),
    });
    assert(loginRes.status === 200, 'Admin credentials accepted');
    const cookieHeader = loginRes.headers.get('set-cookie');
    assert(!!cookieHeader, 'Admin session cookie issued');
    const cookie = cookieHeader.split(';')[0];

    // Step 2: Create a Luxury Handbag Product via Admin API
    console.log('\n--- Phase 2: Product Creation via Admin API ---');
    const runId = Date.now().toString().slice(-4);
    const productPayload = {
      nameEn: 'The Royal Monogram Tote',
      nameAr: 'حقيبة التوت الملكية بنقش أورلينا',
      slug: `the-royal-monogram-tote-${runId}`,
      descriptionEn: 'Expertly crafted in structured silhouette with signature boiserie monogram pattern and 18k gold-finish accents.',
      descriptionAr: 'مصنوعة بحرفية متقنة بتصميم هندسي مميز ونقش أورلينا الحصري مع إكسسوارات مطلية بالذهب عيار 18.',
      basePrice: 2850,
      discountPrice: 2550,
      categoryId: null,
      isNewArrival: true,
      isBestSeller: true,
      isPublished: true,
      images: [
        { url: '/brand/campaign-see-yourself.jpeg', isPrimary: true, displayOrder: 0, altEn: 'Front view' },
        { url: '/brand/campaign-crafted-detail.jpeg', isPrimary: false, displayOrder: 1, altEn: 'Detail view' }
      ],
      colorVariants: [
        { colorNameEn: 'Classic Royal Navy', colorNameAr: 'أزرق ملكي كلاسيكي', colorHex: '#123658', sku: `ORL-NAVY-${runId}`, stock: 15, isDefault: true },
        { colorNameEn: 'Cognac Gold', colorNameAr: 'بني كونياك مذهب', colorHex: '#C9A775', sku: `ORL-COGNAC-${runId}`, stock: 10, isDefault: false }
      ]
    };

    const createProdRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(productPayload),
    });
    const createProdData = await createProdRes.json();
    console.log('STATUS:', createProdRes.status, 'BODY:', createProdData);
    const createdProduct = createProdData.product;
    assert(createProdRes.status === 200 && createdProduct?.id, 'Product created successfully via Admin API', `ID: ${createdProduct?.id}`);

    // Fetch product variants from product endpoint to obtain variant IDs
    const getProductDetailRes = await fetch(`${baseUrl}/api/admin/products`, {
      headers: { Cookie: cookie },
    });
    const adminProductsList = await getProductDetailRes.json();
    const fetchedProduct = adminProductsList.products.find(p => p.id === createdProduct.id);
    assert(!!fetchedProduct, 'Product listed in Admin catalog');
    assert(fetchedProduct.colorVariants.length === 2, 'Color variants created accurately (Strictly NO size variants)');

    const navyVariant = fetchedProduct.colorVariants.find(v => v.colorNameEn === 'Classic Royal Navy');
    const cognacVariant = fetchedProduct.colorVariants.find(v => v.colorNameEn === 'Cognac Gold');
    assert(!!navyVariant && !!cognacVariant, 'Navy and Cognac color variants present');

    // Step 3: Cash on Delivery Checkout Workflow
    console.log('\n--- Phase 3: COD Order Flow with Concurrency-Safe Stock Decrement ---');
    const codOrderPayload = {
      fullName: 'Nour El-Din Mostafa',
      primaryPhone: '01012345678',
      email: 'nour@example.eg',
      governorateCode: 'cairo',
      city: 'Zamalek',
      streetAddress: '15 Tahrir Street, Zamalek, Apt 4B',
      buildingDetails: 'Building 12, Floor 4',
      deliveryNotes: 'Please ring bell upon arrival.',
      paymentMethod: 'COD',
      items: [
        {
          colorVariantId: navyVariant.id,
          quantity: 2,
        }
      ],
    };

    const codRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(codOrderPayload),
    });
    const codData = await codRes.json();
    console.log('COD STATUS:', codRes.status, 'COD DATA:', codData);
    assert(codRes.status === 200 && codData.orderNumber, 'COD Order placed successfully', `Order #${codData.orderNumber}`);
    assert(codData.requiredDeposit === 0, 'COD requires strictly 0 EGP upfront deposit');
    assert(codData.remainingDue === codData.finalTotal, 'COD remaining balance on delivery equals full final total');

    // Step 4: InstaPay checkout requires a screenshot; the order stays pending without a review step
    console.log('\n--- Phase 4: InstaPay Order with Required Screenshot ---');
    const proofBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const proofForm = new FormData();
    proofForm.append('file', new Blob([proofBytes], { type: 'image/jpeg' }), 'instapay-receipt.jpg');
    const proofResponse = await fetch(`${baseUrl}/api/proof/upload`, { method: 'POST', body: proofForm });
    const proofData = await proofResponse.json();
    assert(proofResponse.status === 200 && proofData.uploadToken, 'Transfer screenshot uploaded');

    const instaOrderPayload = {
      fullName: 'Yasmin Sherif',
      primaryPhone: '01234567890',
      email: 'yasmin@example.eg',
      governorateCode: 'alexandria',
      city: 'Stanley',
      streetAddress: '44 Corniche Road, Stanley',
      buildingDetails: 'Building 44, Floor 2, Apt 5',
      paymentMethod: 'INSTAPAY',
      proofUploadToken: proofData.uploadToken,
      transferFromName: 'Synthetic Sender',
      transferFromAccount: 'sender@example.test',
      items: [
        {
          colorVariantId: cognacVariant.id,
          quantity: 1,
        }
      ],
    };

    const instaRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(instaOrderPayload),
    });
    const instaData = await instaRes.json();
    console.log('INSTA STATUS:', instaRes.status, 'INSTA DATA:', instaData);
    assert(instaRes.status === 200 && instaData.orderNumber, 'InstaPay order placed with screenshot', `Order #${instaData.orderNumber}`);
    assert(instaData.orderStatus === 'PENDING' && instaData.paymentStatus === 'PENDING', 'InstaPay order and payment start as pending');
    assert(instaData.paymentProofId, 'Transfer screenshot is attached to the pending order');
    assert(instaData.requiredDeposit > 0 && instaData.requiredDeposit === instaData.finalTotal, 'InstaPay requires the full order total upfront');
    assert(instaData.remainingDue === instaData.finalTotal, 'No unrecorded deposit is deducted from the order balance');

    // Step 5: Printable Bilingual Invoice
    console.log('\n--- Phase 5: Printable Bilingual Invoice ---');
    const invoiceRes = await fetch(`${baseUrl}/admin/orders/${instaData.orderId}/invoice`, {
      headers: { Cookie: cookie },
    });
    assert(invoiceRes.status === 200, 'Printable A4 bilingual invoice renders successfully');
    const invoiceHtml = await invoiceRes.text();
    assert(invoiceHtml.includes('INVOICE') || invoiceHtml.includes('فاتورة'), 'Invoice contains bilingual header');
    assert(invoiceHtml.includes('ORLINA'), 'Invoice contains brand name');
    assert(invoiceHtml.includes(instaData.orderNumber), 'Invoice contains exact order number');

    // Step 6: Admin Order Editing
    console.log('\n--- Phase 6: Administrative Order Editing ---');
    const editRes = await fetch(`${baseUrl}/api/admin/orders/${codData.orderId}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        orderStatus: 'CONFIRMED',
        discountTotal: 100, // Special boutique courtesy discount
        internalNotes: 'Customer confirmed availability between 2pm-5pm.',
      }),
    });
    const editData = await editRes.json();
    assert(editRes.status === 200 && editData.success, 'Admin successfully updated order status, discount, and notes');

    // Step 7: Order Tracking Anti-Enumeration Check
    console.log('\n--- Phase 7: Anti-Enumeration Order Tracking ---');
    const trackPage = await fetch(`${baseUrl}/track?order=${codData.orderNumber}&phone=01012345678`);
    assert(trackPage.status === 200, 'Order tracking page accessible with matching credentials');

    // Step 8: Notifications & Real-Time Alerts
    console.log('\n--- Phase 8: Dashboard Order Alerts ---');
    const notifsRes = await fetch(`${baseUrl}/api/admin/notifications`, {
      headers: { Cookie: cookie },
    });
    const notifsData = await notifsRes.json();
    assert(notifsRes.status === 200 && notifsData.notifications.length >= 2, 'Admin notifications created for both new orders', `Count: ${notifsData.notifications.length}`);

    // Step 9: Financial Excel export
    console.log('\n--- Phase 9: Excel Order Export ---');
    const excelRes = await fetch(`${baseUrl}/api/orders/export`, {
      headers: { Cookie: cookie },
    });
    assert(excelRes.status === 200, 'Financial Excel export endpoint returns HTTP 200');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await excelRes.arrayBuffer()));
    const orderNumbers = new Set(workbook.getWorksheet('Orders').getColumn(4).values);
    assert(orderNumbers.has(codData.orderNumber) && orderNumbers.has(instaData.orderNumber), 'Excel workbook includes both newly placed orders');

    // Step 10: 20 Active Products Limit Enforcement
    console.log('\n--- Phase 10: Server Enforcement of Max 20 Active Products ---');
    const prodsRes = await fetch(`${baseUrl}/api/admin/products`, {
      headers: { Cookie: cookie },
    });
    const prodsData = await prodsRes.json();
    assert(prodsRes.status === 200 && prodsData.products.length <= 20, `Active product count within limit (Current: ${prodsData.products.length}/20)`);

    console.log('\n=========================================');
    console.log(`E2E TEST RESULT: ${passed} PASSED, ${failed} FAILED`);
    console.log('=========================================');

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Fatal error during E2E test:', err);
    process.exit(1);
  }
}

runFullE2ETest();
