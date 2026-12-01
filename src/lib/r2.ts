import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const SAFE_PROOF_KEY_REGEX = /^proofs\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/(preSubmit|codeFilled|final)\.(png|jpg|jpeg|webp)$/;

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}

function getR2Client(): S3Client {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) are missing.');
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey
    }
  });
}

export function isSafeProofObjectKey(key?: string | null): key is string {
  if (!key || typeof key !== 'string') return false;
  if (key.includes('..') || key.includes('\\')) return false;
  return SAFE_PROOF_KEY_REGEX.test(key);
}

/**
 * Creates a short-lived presigned PUT URL for private R2 proof upload.
 */
export async function createPresignedUploadUrl(
  key: string,
  contentType = 'image/png',
  expiresIn = 300
): Promise<string> {
  if (!isSafeProofObjectKey(key)) {
    throw new Error('Invalid proof object key format.');
  }
  const bucket = process.env.R2_BUCKET_NAME;
  if (!bucket) {
    throw new Error('R2_BUCKET_NAME environment variable is not set.');
  }

  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType
  });

  return await getSignedUrl(client, command, { expiresIn });
}

/**
 * Creates a short-lived signed GET URL for private proof screenshot viewing.
 */
export async function createPresignedViewUrl(
  key: string,
  expiresIn = 300
): Promise<string | null> {
  if (!isSafeProofObjectKey(key) || !isR2Configured()) {
    return null;
  }

  const bucket = process.env.R2_BUCKET_NAME!;
  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key
  });

  return await getSignedUrl(client, command, { expiresIn });
}
