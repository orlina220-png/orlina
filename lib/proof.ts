import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { prisma, type DbTransaction } from './prisma';
import { MAX_PAYMENT_PROOF_FILE_SIZE_BYTES } from './payment-proof-upload';

type DbClient = Pick<DbTransaction, 'paymentProof'>;

const UPLOADS_PRIVATE_DIR = path.resolve(process.cwd(), 'uploads', 'proofs');
export const MAX_PAYMENT_PROOF_SIZE_BYTES = MAX_PAYMENT_PROOF_FILE_SIZE_BYTES;
const TOKEN_EXPIRY_MINUTES = 30;
// The public media Worker only serves catalog keys.
const PROOF_KEY = /^proofs\/[a-f0-9]{48}\.(?:jpg|png|webp)$/;

interface ProofBucket {
  put(key: string, body: Uint8Array, options: {
    httpMetadata: { contentType: string; cacheControl: string };
  }): Promise<unknown>;
  head(key: string): Promise<object | null>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
}

function privateProofBucket(): ProofBucket {
  const { env } = getCloudflareContext();
  const bucket = (env as CloudflareEnv & { CATALOG_MEDIA?: ProofBucket }).CATALOG_MEDIA;
  if (!bucket) throw new Error('Private payment proof storage is unavailable.');
  return bucket;
}

export class InvalidPaymentProofFileError extends Error {}
export class PaymentProofTokenError extends Error {}

// Magic byte signatures
const MAGIC_SIGNATURES: { [mime: string]: (buffer: Buffer) => boolean } = {
  'image/jpeg': (buf) => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  'image/png': (buf) =>
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a,
  'image/webp': (buf) =>
    buf.length > 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP',
};

export interface ValidateAndStoreProofResult {
  uploadToken: string;
  originalFileName: string;
  fileSizeBytes: number;
  mimeType: string;
  expiresAt: Date;
}

export function detectMimeFromBytes(buffer: Buffer): string | null {
  for (const [mime, validator] of Object.entries(MAGIC_SIGNATURES)) {
    if (validator(buffer)) {
      return mime;
    }
  }
  return null;
}

export async function storePaymentProofScreenshot(
  fileBuffer: Buffer,
  originalFileName: string
): Promise<ValidateAndStoreProofResult> {
  if (fileBuffer.length > MAX_PAYMENT_PROOF_SIZE_BYTES) {
    throw new InvalidPaymentProofFileError('File exceeds maximum size limit of 25MB.');
  }

  const detectedMime = detectMimeFromBytes(fileBuffer);
  if (!detectedMime) {
    throw new InvalidPaymentProofFileError('Invalid file format. Only authentic JPG, PNG, and WebP images are allowed.');
  }

  const uploadToken = crypto.randomBytes(24).toString('hex');
  const fileExt = detectedMime === 'image/jpeg' ? 'jpg' : detectedMime === 'image/png' ? 'png' : 'webp';
  const safeStoredName = `${uploadToken}.${fileExt}`;
  const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_MINUTES * 60 * 1000);

  const bucket = process.env.ORLINA_CLOUDFLARE === '1' ? privateProofBucket() : null;
  const filePath = bucket ? `proofs/${safeStoredName}` : safeStoredName;
  const bytes = new Uint8Array(fileBuffer);
  try {
    if (bucket) {
      await bucket.put(filePath, bytes, {
        httpMetadata: { contentType: detectedMime, cacheControl: 'private, no-store' },
      });
    }
    await prisma.paymentProof.create({
      data: {
        uploadToken,
        filePath,
        ...(!bucket && { fileData: bytes }),
        originalFileName: path.basename(originalFileName || `proof.${fileExt}`),
        fileSizeBytes: fileBuffer.length,
        mimeType: detectedMime,
        isUsed: false,
        expiresAt,
      },
      select: { id: true },
    });
  } catch (error) {
    // The caller has received no token. This key is unique to the failed upload.
    await bucket?.delete(filePath).catch(() => console.warn('Payment proof upload cleanup failed.'));
    throw error;
  }

  return {
    uploadToken,
    originalFileName,
    fileSizeBytes: fileBuffer.length,
    mimeType: detectedMime,
    expiresAt,
  };
}

export async function validateAndConsumeProofToken(
  uploadToken: string,
  tx: DbClient = prisma
): Promise<{ proofId: string; filePath: string }> {
  if (!uploadToken || typeof uploadToken !== 'string') {
    throw new PaymentProofTokenError('Payment screenshot upload token is required for prepaid orders.');
  }

  const proof = await tx.paymentProof.findUnique({
    where: { uploadToken },
    select: { id: true, filePath: true, isUsed: true, expiresAt: true },
  });

  if (!proof) {
    throw new PaymentProofTokenError('Payment screenshot upload reference is invalid or was not found.');
  }

  if (proof.isUsed) {
    throw new PaymentProofTokenError('Payment screenshot reference has already been used.');
  }

  if (new Date() > proof.expiresAt) {
    throw new PaymentProofTokenError('Payment screenshot reference has expired. Please re-upload your transfer receipt.');
  }

  if (PROOF_KEY.test(proof.filePath)) {
    if (!await privateProofBucket().head(proof.filePath)) {
      throw new PaymentProofTokenError('Uploaded screenshot is missing. Please upload it again.');
    }
  } else {
    const storedInDatabase = await tx.paymentProof.count({ where: { id: proof.id, fileData: { not: null } } });
    if (!storedInDatabase) {
      try {
        await fs.access(path.join(UPLOADS_PRIVATE_DIR, proof.filePath));
      } catch {
        throw new PaymentProofTokenError('Uploaded screenshot file was corrupted or missing from secure storage.');
      }
    }
  }

  return {
    proofId: proof.id,
    filePath: proof.filePath,
  };
}

export async function getProofFileForAdmin(proofId: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const proof = await prisma.paymentProof.findUnique({
    where: { id: proofId },
    select: { filePath: true, fileData: true, mimeType: true },
  });

  if (!proof) {
    throw new Error('Payment proof not found.');
  }

  if (PROOF_KEY.test(proof.filePath)) {
    const object = await privateProofBucket().get(proof.filePath);
    if (!object) throw new Error('Payment proof not found.');
    return { buffer: Buffer.from(await object.arrayBuffer()), mimeType: proof.mimeType };
  }

  const buffer = proof.fileData
    ? Buffer.from(proof.fileData)
    : await fs.readFile(path.join(UPLOADS_PRIVATE_DIR, proof.filePath));

  return {
    buffer,
    mimeType: proof.mimeType,
  };
}
