import { NextRequest, NextResponse } from 'next/server';
import { InvalidPaymentProofFileError, storePaymentProofScreenshot } from '@/lib/proof';
import { MAX_PAYMENT_PROOF_UPLOAD_BYTES } from '@/lib/payment-proof-upload';
import { readDeviceId, trustedClientIp } from '@/lib/request-identity';
import { CUSTOMER_RESTRICTED_MESSAGE } from '@/lib/restrictions/policy';
import { applyAccessMarker, buildSubject, checkRestrictions, recordBlockedAttempt, RestrictionCheckUnavailableError } from '@/lib/restrictions/enforcement';

const maxMultipartBytes = MAX_PAYMENT_PROOF_UPLOAD_BYTES + 64 * 1024;
class UploadTooLarge extends Error {}

export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get('Content-Length')) > maxMultipartBytes) throw new UploadTooLarge();
    // Payment initiation: a restricted checkout device or address cannot upload a transfer
    // receipt. The phone is checked again when the order itself is placed.
    const restriction = await checkRestrictions(buildSubject({ deviceId: readDeviceId(req), ip: trustedClientIp(req.headers) }), ['ORDER', 'SITE']);
    if (restriction.matches.length) {
      const response = NextResponse.json({ error: CUSTOMER_RESTRICTED_MESSAGE, code: 'CHECKOUT_UNAVAILABLE' }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
      await applyAccessMarker(response, restriction.matches).catch(() => undefined);
      await recordBlockedAttempt(restriction.matches, 'BLOCKED_PAYMENT');
      return response;
    }
    if (!req.body || !req.headers.get('Content-Type')?.startsWith('multipart/form-data;')) {
      return NextResponse.json({ error: 'No screenshot file provided.' }, { status: 400 });
    }
    let received = 0;
    const limited = req.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxMultipartBytes) return controller.error(new UploadTooLarge());
        controller.enqueue(chunk);
      },
    }));
    const formData = await new Response(limited, { headers: req.headers }).formData().catch((error: unknown) => {
      if (error instanceof UploadTooLarge) throw error;
      throw new InvalidPaymentProofFileError('The screenshot upload could not be read. Please select the image again.');
    });
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No screenshot file provided.' }, { status: 400 });
    }

    if (file.size > MAX_PAYMENT_PROOF_UPLOAD_BYTES) throw new UploadTooLarge();

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await storePaymentProofScreenshot(buffer, file.name);

    return NextResponse.json({
      success: true,
      uploadToken: result.uploadToken,
      originalFileName: result.originalFileName,
      fileSizeBytes: result.fileSizeBytes,
      expiresAt: result.expiresAt,
    });
  } catch (err: unknown) {
    if (err instanceof RestrictionCheckUnavailableError) {
      return NextResponse.json({ error: 'We could not accept the screenshot right now. Please try again in a moment.' }, { status: 503, headers: { 'Retry-After': '10' } });
    }
    if (err instanceof UploadTooLarge) {
      return NextResponse.json({ error: 'The screenshot must be compressed to 4 MB before upload.' }, { status: 413 });
    }
    if (err instanceof InvalidPaymentProofFileError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error('Proof upload error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'We could not save the screenshot right now. Please try again in a moment.' },
      { status: 503, headers: { 'Retry-After': '10' } }
    );
  }
}
