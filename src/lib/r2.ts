import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const SAFE_PROOF_KEY_REGEX =
  /^proofs\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/(preSubmit|codeFilled|final)\.(png|jpg|jpeg|webp)$/;

const SAFE_RESUME_KEY_REGEX =
  /^resumes\/[a-zA-Z0-9_-]+\/resume\.pdf$/;

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}

export function getR2Client(): S3Client {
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

export function isSafeProofObjectKey(key?: string | null, expectedUserId?: string): key is string {
  if (!key || typeof key !== 'string') return false;
  if (key.includes('..') || key.includes('\\')) return false;
  if (!SAFE_PROOF_KEY_REGEX.test(key)) return false;
  if (expectedUserId && !key.startsWith(`proofs/${expectedUserId}/`)) return false;
  return true;
}

export function isSafeResumeObjectKey(key?: string | null, expectedUserId?: string): key is string {
  if (!key || typeof key !== 'string') return false;
  if (key.includes('..') || key.includes('\\')) return false;
  if (!SAFE_RESUME_KEY_REGEX.test(key)) return false;
  if (expectedUserId && key !== `resumes/${expectedUserId}/resume.pdf`) return false;
  return true;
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

  return await getSignedUrl(client, command, { expiresIn: Math.min(300, expiresIn) });
}

/**
 * Creates a short-lived (max 300s) signed GET URL for private proof screenshot viewing.
 */
export async function createPresignedViewUrl(
  key: string,
  expiresIn = 300,
  expectedUserId?: string
): Promise<string | null> {
  if (!isSafeProofObjectKey(key, expectedUserId) || !isR2Configured()) {
    return null;
  }

  const bucket = process.env.R2_BUCKET_NAME!;
  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key
  });

  return await getSignedUrl(client, command, { expiresIn: Math.min(300, expiresIn) });
}

/**
 * Uploads the user's private PDF resume to R2 at `resumes/${userId}/resume.pdf` (overwriting prior version).
 */
export async function uploadResumePdfToR2(
  userId: string,
  pdfBuffer: Buffer,
  clientOverride?: Pick<S3Client, 'send'>
): Promise<string> {
  const objectKey = `resumes/${userId}/resume.pdf`;
  if (!isSafeResumeObjectKey(objectKey, userId)) {
    throw new Error('Invalid userId for R2 resume key.');
  }

  const bucket = process.env.R2_BUCKET_NAME;
  if (!bucket) {
    throw new Error('R2_BUCKET_NAME environment variable is not set.');
  }

  const client = clientOverride || getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: pdfBuffer,
      ContentType: 'application/pdf'
    })
  );

  return objectKey;
}

/**
 * Creates a short-lived (max 300s) presigned GET URL so the runner can download the user's private resume PDF.
 */
export async function createPresignedResumeViewUrl(
  key: string,
  expiresIn = 300,
  expectedUserId?: string
): Promise<string | null> {
  if (!isSafeResumeObjectKey(key, expectedUserId) || !isR2Configured()) {
    return null;
  }

  const bucket = process.env.R2_BUCKET_NAME!;
  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key
  });

  return await getSignedUrl(client, command, { expiresIn: Math.min(300, expiresIn) });
}

async function deleteObjectsByPrefix(
  prefix: string,
  clientOverride?: Pick<S3Client, 'send'>
): Promise<number> {
  const bucket = process.env.R2_BUCKET_NAME;
  if (!prefix || !bucket || (!clientOverride && !isR2Configured())) {
    return 0;
  }

  const client = clientOverride || getR2Client();
  let continuationToken: string | undefined;
  let deletedCount = 0;

  do {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken
      })
    );

    const objects = (listed.Contents || [])
      .map(item => item.Key)
      .filter((k): k is string => Boolean(k && k.startsWith(prefix)))
      .map(Key => ({ Key }));

    if (objects.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: objects, Quiet: true }
        })
      );
      deletedCount += objects.length;
    }

    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);

  return deletedCount;
}

/**
 * Deletes all Cloudflare R2 objects under `proofs/${userId}/` for GDPR/DPDP account erasure.
 */
export async function deleteAllUserProofs(
  userId: string,
  clientOverride?: Pick<S3Client, 'send'>
): Promise<{ deletedCount: number }> {
  if (!userId) return { deletedCount: 0 };
  const deletedCount = await deleteObjectsByPrefix(`proofs/${userId}/`, clientOverride);
  return { deletedCount };
}

/**
 * Deletes both `proofs/${userId}/` and `resumes/${userId}/` prefixes on account deletion.
 */
export async function deleteAllUserR2Objects(
  userId: string,
  clientOverride?: Pick<S3Client, 'send'>
): Promise<{ proofsDeleted: number; resumesDeleted: number; deletedCount: number }> {
  if (!userId) {
    return { proofsDeleted: 0, resumesDeleted: 0, deletedCount: 0 };
  }
  const [proofsDeleted, resumesDeleted] = await Promise.all([
    deleteObjectsByPrefix(`proofs/${userId}/`, clientOverride),
    deleteObjectsByPrefix(`resumes/${userId}/`, clientOverride)
  ]);
  return {
    proofsDeleted,
    resumesDeleted,
    deletedCount: proofsDeleted + resumesDeleted
  };
}
