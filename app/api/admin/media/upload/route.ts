import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { validateMedia } from '@/lib/media-processing';
import { selectUploadProvider, uploadToR2 } from '@/lib/media-storage';
import { getCatalogMediaBindings } from '@/lib/media-cloudflare';

export async function POST(req: NextRequest) {
  try {
    await requireAdminSession();
    const formData = await req.formData();
    const rawFiles = formData.getAll('files').filter((value): value is File => value instanceof File);
    const singleValue = formData.get('file');
    const singleFile = singleValue instanceof File ? singleValue : null;
    const filesToUpload = rawFiles.length > 0 ? rawFiles : (singleFile ? [singleFile] : []);

    if (filesToUpload.length === 0) {
      return NextResponse.json({ error: 'No media files provided' }, { status: 400 });
    }

    const bindings = getCatalogMediaBindings();
    const provider = selectUploadProvider(process.env, bindings);
    if (provider === 'unavailable') {
      return NextResponse.json({ error: 'Media uploads are not configured on this deployment.' }, { status: 503 });
    }
    const useR2 = provider === 'r2';
    const useCloudinary = provider === 'cloudinary';
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    const uploadedUrls: string[] = [];
    const failures: Array<{ name: string; message: string }> = [];

    const localUploadsDir = path.resolve(process.cwd(), 'public', 'uploads', 'products');
    if (provider === 'local') {
      await fs.mkdir(localUploadsDir, { recursive: true });
    }

    for (const file of filesToUpload) {
      try {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      // The real file signature must match an allowed type; the declared type alone is not trusted.
      const mediaType = validateMedia(buffer, file.type);

      if (useR2) {
        const { url } = await uploadToR2(buffer, mediaType.type, process.env, bindings);
        uploadedUrls.push(url);
      } else if (useCloudinary) {
        const timestamp = Math.round(new Date().getTime() / 1000);
        const signaturePayload = `folder=orlina/catalog&timestamp=${timestamp}${apiSecret}`;
        const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

        const cloudinaryFormData = new FormData();
        cloudinaryFormData.append('file', new Blob([buffer], { type: mediaType.type }), file.name);
        cloudinaryFormData.append('api_key', apiKey!);
        cloudinaryFormData.append('timestamp', String(timestamp));
        cloudinaryFormData.append('signature', signature);
        cloudinaryFormData.append('folder', 'orlina/catalog');

        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${mediaType.kind}/upload`, {
          method: 'POST',
          body: cloudinaryFormData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(`Cloudinary upload failed: ${errorData.error?.message || response.statusText}`);
        }

        const uploadResult = await response.json();
        uploadedUrls.push(uploadResult.secure_url);
      } else {
        const ext = `.${mediaType.extension}`;
        const filename = `orlina-prod-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
        const filePath = path.join(localUploadsDir, filename);

        await fs.writeFile(filePath, buffer);
        uploadedUrls.push(`/uploads/products/${filename}`);
      }
      } catch (error) {
        failures.push({ name: file.name, message: error instanceof Error ? error.message : 'Upload failed' });
      }
    }

    if (!uploadedUrls.length) return NextResponse.json({ error: failures[0]?.message || 'No photos were uploaded.', failures }, { status: 502 });

    return NextResponse.json({
      success: true,
      urls: uploadedUrls,
      url: uploadedUrls[0] || null,
      count: uploadedUrls.length,
      failures,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('UNAUTHORIZED')) {
      return NextResponse.json({ error: 'Administrator session required.' }, { status: 401 });
    }
    console.error('Media upload error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
