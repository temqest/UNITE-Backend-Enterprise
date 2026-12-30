"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getS3BucketName = getS3BucketName;
exports.getS3Region = getS3Region;
exports.isS3Configured = isS3Configured;
exports.getS3Client = getS3Client;
exports.isS3ObjectKey = isS3ObjectKey;
exports.uploadObjectToS3 = uploadObjectToS3;
exports.deleteObjectFromS3 = deleteObjectFromS3;
exports.getPresignedDownloadUrl = getPresignedDownloadUrl;
exports.resolveMaybeS3Url = resolveMaybeS3Url;
exports.attachS3ProfilePictureUrls = attachS3ProfilePictureUrls;
exports.resolveEventMediaFields = resolveEventMediaFields;
const client_s3_1 = require("@aws-sdk/client-s3");
const s3_request_presigner_1 = require("@aws-sdk/s3-request-presigner");
const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour
let cachedClient = null;
let cachedRegion = null;
function getS3BucketName() {
    return (process.env.S3_BUCKET_NAME || '').trim();
}
function getS3Region() {
    return (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || '').trim();
}
function isS3Configured() {
    return Boolean(getS3BucketName() && getS3Region());
}
function getS3Client() {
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
            ? new client_s3_1.S3Client({
                region,
                credentials: { accessKeyId, secretAccessKey },
            })
            : new client_s3_1.S3Client({ region });
    cachedRegion = region;
    return cachedClient;
}
function isS3ObjectKey(value) {
    if (typeof value !== 'string')
        return false;
    const trimmed = value.trim();
    if (!trimmed)
        return false;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
        return false;
    }
    return trimmed.startsWith('orgs/') || trimmed.startsWith('events/') || trimmed.startsWith('users/');
}
async function uploadObjectToS3(input) {
    const bucket = getS3BucketName();
    if (!bucket) {
        throw new Error('S3_BUCKET_NAME is not configured.');
    }
    const client = getS3Client();
    await client.send(new client_s3_1.PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: input.cacheControl ?? 'private, max-age=31536000',
    }));
    return { bucket, key: input.key };
}
async function deleteObjectFromS3(key) {
    const bucket = getS3BucketName();
    if (!bucket || !isS3ObjectKey(key))
        return;
    const client = getS3Client();
    await client.send(new client_s3_1.DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
    }));
}
async function getPresignedDownloadUrl(key, expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS) {
    const bucket = getS3BucketName();
    if (!bucket) {
        throw new Error('S3_BUCKET_NAME is not configured.');
    }
    const client = getS3Client();
    return (0, s3_request_presigner_1.getSignedUrl)(client, new client_s3_1.GetObjectCommand({
        Bucket: bucket,
        Key: key,
    }), { expiresIn: expiresInSeconds });
}
async function resolveMaybeS3Url(value, expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS) {
    if (!value || typeof value !== 'string')
        return null;
    if (!isS3ObjectKey(value))
        return value;
    if (!isS3Configured())
        return null;
    try {
        return await getPresignedDownloadUrl(value, expiresInSeconds);
    }
    catch (err) {
        console.error('[s3] Failed to sign object URL:', err instanceof Error ? err.message : 'unknown');
        return null;
    }
}
async function attachS3ProfilePictureUrls(input) {
    if (!isS3Configured())
        return input;
    const isArray = Array.isArray(input);
    const items = isArray ? input : [input];
    if (items.length === 0)
        return input;
    const resolved = await Promise.all(items.map(async (item) => {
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
    }));
    return isArray ? resolved : resolved[0];
}
async function resolveEventMediaFields(event) {
    if (!isS3Configured())
        return event;
    const nextImageUrl = event.image_url && isS3ObjectKey(event.image_url)
        ? await resolveMaybeS3Url(event.image_url)
        : event.image_url;
    const rawAttachments = Array.isArray(event.post_event_attachments)
        ? event.post_event_attachments
        : null;
    const nextAttachments = rawAttachments
        ? await Promise.all(rawAttachments.map(async (entry) => {
            if (isS3ObjectKey(entry)) {
                return (await resolveMaybeS3Url(entry)) ?? entry;
            }
            return entry;
        }))
        : event.post_event_attachments;
    return {
        ...event,
        image_url: nextImageUrl ?? null,
        ...(rawAttachments ? { post_event_attachments: nextAttachments } : {}),
    };
}
