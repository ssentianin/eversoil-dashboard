import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash } from 'crypto';
import sharp from 'sharp';
import { config } from '../config';

const s3 = new S3Client({ region: config.AWS_REGION });

export async function uploadPhoto(
  fileBuffer: Buffer,
  mimeType: string,
  checkinId: string,
  filename: string,
): Promise<{ s3Key: string; s3Url: string; fileHash: string; fileSizeBytes: number }> {
  const fileHash = createHash('sha256').update(fileBuffer).digest('hex');

  const optimized = await sharp(fileBuffer)
    .rotate()
    .resize({ width: 2048, withoutEnlargement: true })
    .jpeg({ quality: 85, progressive: true })
    .toBuffer();

  const s3Key = `checkins/${checkinId}/${Date.now()}-${filename.replace(/[^a-zA-Z0-9.-]/g, '_')}.jpg`;

  await s3.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: s3Key,
      Body: optimized,
      ContentType: 'image/jpeg',
      Metadata: { originalHash: fileHash, checkinId },
    }),
  );

  const s3Url = `https://${config.S3_BUCKET}.s3.${config.AWS_REGION}.amazonaws.com/${s3Key}`;
  return { s3Key, s3Url, fileHash, fileSizeBytes: fileBuffer.length };
}

export async function uploadLabReport(
  fileBuffer: Buffer,
  filename: string,
  type: 'soil' | 'nutrient',
  refId: string,
): Promise<string> {
  const s3Key = `lab-reports/${type}/${refId}/${filename}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: s3Key,
      Body: fileBuffer,
      ContentType: 'application/pdf',
    }),
  );
  return s3Key;
}

export async function getSignedPhotoUrl(s3Key: string, expiresIn = 900): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: s3Key }), { expiresIn });
}

export function hashFile(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}
