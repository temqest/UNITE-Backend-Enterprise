import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

let cachedClient: S3Client | null = null;
let cachedRegion: string | null = null;

export function getS3BucketName(): string {
  return (process.env.S3_BUCKET_NAME || '').trim();
}

export function getS3Region(): string {
  return (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || '').trim();
}

export function isS3Configured(): boolean {
  return Boolean(getS3BucketName() && getS3Region());
}

export function getS3Client(): S3Client {
  const region = getS3Region();
  if (!region) {
    throw new Error('AWS_REGION is not configured.');
  }

  if (cachedClient && cachedRegion === region) {
    return cachedClient;
  }

  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim();

  // If explicit keys are set (local dev), pass them; on AWS compute (EC2/ECS/App Runner),
  // omit credentials so the SDK uses the attached IAM Role automatically.
  cachedClient =
    accessKeyId && secretAccessKey
      ? new S3Client({
          region,
          credentials: { accessKeyId, secretAccessKey },
        })
      : new S3Client({ region });

  cachedRegion = region;
  return cachedClient;
}

export function isS3ObjectKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return false;
  }
  return (
    trimmed.startsWith('orgs/') ||
    trimmed.startsWith('events/') ||
    trimmed.startsWith('users/') ||
    trimmed.startsWith('requisitions/')
  );
}

export async function uploadObjectToS3(input: {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}): Promise<{ bucket: string; key: string }> {
  const bucket = getS3BucketName();
  if (!bucket) {
    throw new Error('S3_BUCKET_NAME is not configured.');
  }

  const client = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      CacheControl: input.cacheControl ?? 'private, max-age=31536000',
    })
  );

  return { bucket, key: input.key };
}

export async function deleteObjectFromS3(key: string): Promise<void> {
  const bucket = getS3BucketName();
  if (!bucket || !isS3ObjectKey(key)) return;

  const client = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}

export async function getPresignedDownloadUrl(
  key: string,
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<string> {
  const bucket = getS3BucketName();
  if (!bucket) {
    throw new Error('S3_BUCKET_NAME is not configured.');
  }

  const client = getS3Client();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    { expiresIn: expiresInSeconds }
  );
}

export async function getPresignedUploadUrl(input: {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const bucket = getS3BucketName();
  if (!bucket) {
    throw new Error('S3_BUCKET_NAME is not configured.');
  }

  const client = getS3Client();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: input.key,
      ContentType: input.contentType,
    }),
    { expiresIn: input.expiresInSeconds ?? 600 }
  );
}

export async function resolveMaybeS3Url(
  value: string | null | undefined,
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<string | null> {
  if (!value || typeof value !== 'string') return null;
  if (!isS3ObjectKey(value)) return value;
  if (!isS3Configured()) return null;

  try {
    return await getPresignedDownloadUrl(value, expiresInSeconds);
  } catch (err) {
    console.error('[s3] Failed to sign object URL:', err instanceof Error ? err.message : 'unknown');
    return null;
  }
}

export async function attachS3ProfilePictureUrls<
  T extends { profile_picture_path?: string | null; profile_picture_url?: string | null }
>(input: T | T[]): Promise<T | T[]> {
  if (!isS3Configured()) return input;

  const isArray = Array.isArray(input);
  const items = isArray ? input : [input];
  if (items.length === 0) return input;

  const resolved = await Promise.all(
    items.map(async (item) => {
      const pathKey = item.profile_picture_path;
      if (pathKey && isS3ObjectKey(pathKey)) {
        // Skip signing if a non-empty legacy data URL is stored directly
        if (typeof item.profile_picture_url === 'string' && item.profile_picture_url.startsWith('data:')) {
          return item;
        }
        const signed = await resolveMaybeS3Url(pathKey);
        return signed ? { ...item, profile_picture_url: signed } : item;
      }
      return item;
    })
  );

  return isArray ? resolved : resolved[0];
}

export async function resolveEventMediaFields<
  T extends { image_url?: string | null; post_event_attachments?: string[] | null }
>(event: T): Promise<T> {
  if (!isS3Configured()) return event;

  const nextImageUrl =
    event.image_url && isS3ObjectKey(event.image_url)
      ? await resolveMaybeS3Url(event.image_url)
      : event.image_url;

  const rawAttachments = Array.isArray(event.post_event_attachments)
    ? event.post_event_attachments
    : null;
  const nextAttachments = rawAttachments
    ? await Promise.all(
        rawAttachments.map(async (entry) => {
          if (isS3ObjectKey(entry)) {
            return (await resolveMaybeS3Url(entry)) ?? entry;
          }
          return entry;
        })
      )
    : event.post_event_attachments;

  return {
    ...event,
    image_url: nextImageUrl ?? null,
    ...(rawAttachments ? { post_event_attachments: nextAttachments } : {}),
  };
}
