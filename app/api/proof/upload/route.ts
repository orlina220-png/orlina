import { NextRequest, NextResponse } from 'next/server';
import { storePaymentProofScreenshot } from '@/lib/proof';
import { MAX_PAYMENT_PROOF_UPLOAD_BYTES } from '@/lib/payment-proof-upload';

const maxMultipartBytes = MAX_PAYMENT_PROOF_UPLOAD_BYTES + 64 * 1024;
class UploadTooLarge extends Error {}

export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get('Content-Length')) > maxMultipartBytes) throw new UploadTooLarge();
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
    const formData = await new Response(limited, { headers: req.headers }).formData();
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
    if (err instanceof UploadTooLarge) {
      return NextResponse.json({ error: 'The screenshot must be compressed to 4 MB before upload.' }, { status: 413 });
    }
    console.error('Proof upload error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Failed to upload and validate screenshot.' },
      { status: 400 }
    );
  }
}
