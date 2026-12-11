import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '@/lib/phone';
import { leadEventId, type MetaBrowserEvent } from '@/lib/analytics/meta-config';
import { buildLeadEvent, getMetaRequestContext, isMetaCapiConfigured, sendMetaEvents } from '@/lib/analytics/meta-capi';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, phone, email, subject, message } = body;

    // Validate inputs
    if (!phone || !isValidEgyptianPhone(phone)) {
      return NextResponse.json(
        { error: 'Please enter a valid Egyptian mobile number (e.g. 010, 011, 012, 015).' },
        { status: 400 }
      );
    }

    if (email && email.trim() && !email.includes('@')) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    if (!subject || subject.trim().length < 2) {
      return NextResponse.json(
        { error: 'Please select or enter an inquiry subject.' },
        { status: 400 }
      );
    }

    if (!message || message.trim().length < 5) {
      return NextResponse.json(
        { error: 'Please enter your message or feedback (at least 5 characters).' },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeEgyptianPhone(phone);
    const clientName = name?.trim() || 'Valued Clientele';
    const clientEmail = (email && email.trim()) ? email.trim().toLowerCase() : `${normalizedPhone}@client.orlina-eg.com`;

    // 1. Create In-Dashboard Notification for Admin immediately
    await prisma.notification.create({
      data: {
        type: 'CONTACT_INQUIRY',
        titleEn: `Inquiry from ${clientName} (${normalizedPhone})`,
        titleAr: `استفسار جديد من ${clientName} (${normalizedPhone})`,
        messageEn: `Subject: ${subject.trim()} — ${message.trim().slice(0, 100)}...`,
        messageAr: `الموضوع: ${subject.trim()} — ${message.trim().slice(0, 100)}...`,
        isRead: false,
      },
    });

    // 2. Insert into ContactMessage table for the Admin Contact Messages page
    const contactMessage = await prisma.contactMessage.create({
      data: {
        name: clientName,
        phone: normalizedPhone,
        email: clientEmail,
        subject: subject.trim(),
        message: message.trim(),
        isRead: false,
      },
    });

    // 3. Meta Lead: only after the message is stored; one event ID per stored message.
    const metaContext = getMetaRequestContext(req);
    let metaLead: MetaBrowserEvent | null = null;
    if (metaContext.marketingAllowed && contactMessage?.id) {
      const eventId = leadEventId(contactMessage.id);
      metaLead = { eventName: 'Lead', eventId, customData: {} };
      if (isMetaCapiConfigured()) {
        const leadEvent = buildLeadEvent({
          eventId,
          phone: normalizedPhone,
          email: typeof email === 'string' ? email : null,
          fullName: typeof name === 'string' ? name : null,
          context: metaContext,
        });
        after(async () => {
          await sendMetaEvents([leadEvent], { logSuccess: true }).catch(() => undefined);
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Thank you for reaching out to ORLINA. Our boutique concierge will respond promptly.',
      metaLead,
    });
  } catch (err: unknown) {
    console.error('Contact form submission error:', err);
    // Never echo internal error text (it can contain database details) to the visitor.
    return NextResponse.json(
      { error: 'Failed to submit inquiry. Please try again or reach out directly on WhatsApp.' },
      { status: 500 }
    );
  }
}
