import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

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

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    const useCloudinary = Boolean(cloudName && apiKey && apiSecret);

    const uploadedUrls: string[] = [];
    const failures: Array<{ name: string; message: string }> = [];

    const localUploadsDir = path.resolve(process.cwd(), 'public', 'uploads', 'products');
    if (!useCloudinary) {
      await fs.mkdir(localUploadsDir, { recursive: true });
    }

    for (const file of filesToUpload) {
      try {
      const supportedTypes: Record<string, { extension: string; resourceType: 'image' | 'video' }> = {
        'image/jpeg': { extension: '.jpg', resourceType: 'image' },
        'image/png': { extension: '.png', resourceType: 'image' },
        'image/webp': { extension: '.webp', resourceType: 'image' },
        'image/gif': { extension: '.gif', resourceType: 'image' },
        'image/avif': { extension: '.avif', resourceType: 'image' },
        'video/mp4': { extension: '.mp4', resourceType: 'video' },
        'video/webm': { extension: '.webm', resourceType: 'video' },
        'video/quicktime': { extension: '.mov', resourceType: 'video' },
      };
      const mediaType = supportedTypes[file.type];
      if (!mediaType) throw new Error(`Unsupported file type for ${file.name}. Use a supported image or MP4, WebM, or MOV video.`);
      if (file.size === 0 || file.size > 100 * 1024 * 1024) throw new Error(`${file.name} must be smaller than 100 MB.`);
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (useCloudinary) {
        const timestamp = Math.round(new Date().getTime() / 1000);
        const signaturePayload = `folder=orlina/catalog&timestamp=${timestamp}${apiSecret}`;
        const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

        const cloudinaryFormData = new FormData();
        cloudinaryFormData.append('file', new Blob([buffer], { type: file.type }), file.name);
        cloudinaryFormData.append('api_key', apiKey!);
        cloudinaryFormData.append('timestamp', String(timestamp));
        cloudinaryFormData.append('signature', signature);
        cloudinaryFormData.append('folder', 'orlina/catalog');

        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${mediaType.resourceType}/upload`, {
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
        const ext = mediaType.extension;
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
    console.error('Media upload error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Upload failed' }, { status: 500 });
  }
}
