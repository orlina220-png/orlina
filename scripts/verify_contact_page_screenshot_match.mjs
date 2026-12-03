import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runTests() {
  console.log('--- VERIFYING CONTACT PAGE MATCHING USER SCREENSHOT ---');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    const res = await fetch('http://localhost:3005/contact');
    assert(res.status === 200, `Contact page returns HTTP 200 (status: ${res.status})`);

    const html = await res.text();

    assert(html.includes("We&#x27;re here") || html.includes("We're here"), 'Contains "We\'re here" heading');
    assert(html.includes("whenever you need us."), 'Contains "whenever you need us." sub-heading');
    assert(html.includes("Have a question about sizing"), 'Contains introductory question paragraph');
    assert(html.includes("WHATSAPP"), 'Contains WHATSAPP channel card');
    assert(html.includes("+20 127 118 8308"), 'Displays official formatted hotline "+20 127 118 8308"');
    assert(html.includes("Fastest response"), 'Contains "Fastest response · Usually within minutes" badge');
    assert(html.includes("LOCATION"), 'Contains LOCATION card');
    assert(html.includes("Egypt"), 'Contains "Egypt" location');
    assert(html.includes("Shipping nationwide"), 'Contains "Shipping nationwide" text');
    assert(html.includes("Chat on WhatsApp"), 'Contains prominent "Chat on WhatsApp" green button');
    assert(html.includes("wa.me/201271188308"), 'WhatsApp link targets 201271188308');
    assert(html.includes("Send us a message"), 'Contains "Send us a message" form title');
    assert(html.includes("Fields marked with * are required"), 'Contains required fields hint');
    assert(html.includes("NAME") && html.includes("EMAIL"), 'Contains Name and Email fields');
    assert(html.includes("MOBILE NUMBER"), 'Contains Mobile Number field');
    assert(html.includes("SUBJECT"), 'Contains Subject field');
    assert(html.includes("MESSAGE"), 'Contains Message textarea');
    assert(html.includes("Send Message"), 'Contains Send Message submit button');

    // Test form submission
    console.log('\nTesting Contact Form Submission via API...');
    const submitRes = await fetch('http://localhost:3005/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Nour El-Sherif',
        email: 'nour.sherif@example.com',
        phone: '01271188308',
        subject: 'Boutique Handbag Inquiry',
        message: 'I would like to ask about the Royal Monogram Tote bag delivery time to Maadi.',
      }),
    });

    assert(submitRes.status === 200, `Form submission returns HTTP 200 (status: ${submitRes.status})`);
    const submitData = await submitRes.json();
    assert(submitData.success === true, 'API returns success confirmation');

    console.log(`\n========================================`);
    console.log(`TOTAL PASSED: ${passed}`);
    console.log(`TOTAL FAILED: ${failed}`);
    console.log(`========================================`);

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Verification error:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
