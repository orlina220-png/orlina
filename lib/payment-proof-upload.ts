export const MAX_PAYMENT_PROOF_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_PAYMENT_PROOF_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function preparePaymentProofFile(file: File): Promise<File> {
  if (file.size <= MAX_PAYMENT_PROOF_UPLOAD_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const maxDimension = 2400;
    let scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));

    for (let attempt = 0; attempt < 7; attempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));

      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the screenshot for upload.');

      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const quality = Math.max(0.55, 0.88 - attempt * 0.05);
      const compressed = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', quality);
      });

      if (!compressed) throw new Error('Could not prepare the screenshot for upload.');
      if (compressed.size <= MAX_PAYMENT_PROOF_UPLOAD_BYTES) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'payment-proof';
        return new File([compressed], `${baseName}.jpg`, {
          type: 'image/jpeg',
          lastModified: file.lastModified,
        });
      }

      scale *= 0.8;
    }

    throw new Error('This screenshot could not be reduced enough to upload. Please choose a smaller image.');
  } finally {
    bitmap.close();
  }
}
