"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadEventImageController = uploadEventImageController;
exports.deleteEventImageController = deleteEventImageController;
exports.uploadEventAttachmentController = uploadEventAttachmentController;
exports.deleteEventAttachmentController = deleteEventAttachmentController;
const crypto_1 = __importDefault(require("crypto"));
const path_1 = __importDefault(require("path"));
const sharp_1 = __importDefault(require("sharp"));
const pg_client_1 = require("../../../../lib/postgres/pg.client");
const s3_client_1 = require("../../../../lib/storage/s3.client");
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ATTACHMENT_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
]);
const MAX_BANNER_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
function sendError(res, statusCode, code, message) {
    res.status(statusCode).json({ success: false, error: { code, message } });
}
function sanitizeFilename(name) {
    const base = path_1.default.basename(name || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
    return base.slice(0, 80) || 'attachment';
}
async function uploadEventImageController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, 'UNAUTHORIZED', 'Active authenticated user required.');
            return;
        }
        const eventId = req.params?.id;
        if (!eventId) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Event ID is required.');
            return;
        }
        if (!req.file) {
            sendError(res, 400, 'VALIDATION_ERROR', 'No image file provided.');
            return;
        }
        if (!IMAGE_MIME_TYPES.has(req.file.mimetype)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Only JPG, PNG, or WebP images are allowed.');
            return;
        }
        if (req.file.size > MAX_BANNER_BYTES) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Event banner image must be under 8 MB.');
            return;
        }
        if (!(0, s3_client_1.isS3Configured)()) {
            sendError(res, 503, 'STORAGE_NOT_CONFIGURED', 'S3 storage is not configured on the server.');
            return;
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const existingRes = await pool.query(`SELECT id, org_id, image_url FROM public.events WHERE id = $1 LIMIT 1`, [eventId]);
        const eventRow = existingRes.rows[0];
        if (!eventRow) {
            sendError(res, 404, 'EVENT_NOT_FOUND', 'Event not found.');
            return;
        }
        if (eventRow.org_id !== req.user.org_id) {
            sendError(res, 403, 'FORBIDDEN', 'You cannot modify an event from another organization.');
            return;
        }
        let processed;
        try {
            processed = await (0, sharp_1.default)(req.file.buffer)
                .resize({ width: 1600, withoutEnlargement: true })
                .webp({ quality: 82 })
                .toBuffer();
        }
        catch {
            sendError(res, 400, 'INVALID_IMAGE', 'The uploaded file is not a valid image.');
            return;
        }
        const key = `orgs/${req.user.org_id}/events/${eventId}/banner-${Date.now()}-${crypto_1.default.randomBytes(4).toString('hex')}.webp`;
        try {
            await (0, s3_client_1.uploadObjectToS3)({
                key,
                body: processed,
                contentType: 'image/webp',
                cacheControl: 'private, max-age=31536000',
            });
        }
        catch (err) {
            console.error('[s3] Event banner upload failed:', err instanceof Error ? err.message : 'unknown');
            sendError(res, 502, 'UPLOAD_FAILED', 'Failed to upload event image to storage.');
            return;
        }
        await pool.query(`UPDATE public.events
       SET image_url = $1, updated_by = $2, updated_at = now()
       WHERE id = $3 AND org_id = $4`, [key, req.user.id, eventId, req.user.org_id]);
        const oldKey = typeof eventRow.image_url === 'string' ? eventRow.image_url : null;
        if (oldKey && (0, s3_client_1.isS3ObjectKey)(oldKey) && oldKey !== key) {
            (0, s3_client_1.deleteObjectFromS3)(oldKey).catch(() => undefined);
        }
        const signedUrl = await (0, s3_client_1.resolveMaybeS3Url)(key);
        res.status(200).json({
            success: true,
            data: {
                event_id: eventId,
                image_key: key,
                image_url: signedUrl,
            },
        });
    }
    catch (err) {
        console.error('[events] uploadEventImageController error:', err instanceof Error ? err.message : 'unknown');
        sendError(res, 500, 'UPLOAD_ERROR', 'Unable to upload event image.');
    }
}
async function deleteEventImageController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, 'UNAUTHORIZED', 'Active authenticated user required.');
            return;
        }
        const eventId = req.params?.id;
        if (!eventId) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Event ID is required.');
            return;
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const existingRes = await pool.query(`SELECT id, org_id, image_url FROM public.events WHERE id = $1 LIMIT 1`, [eventId]);
        const eventRow = existingRes.rows[0];
        if (!eventRow) {
            sendError(res, 404, 'EVENT_NOT_FOUND', 'Event not found.');
            return;
        }
        if (eventRow.org_id !== req.user.org_id) {
            sendError(res, 403, 'FORBIDDEN', 'You cannot modify an event from another organization.');
            return;
        }
        const oldKey = typeof eventRow.image_url === 'string' ? eventRow.image_url : null;
        if (oldKey && (0, s3_client_1.isS3ObjectKey)(oldKey) && (0, s3_client_1.isS3Configured)()) {
            await (0, s3_client_1.deleteObjectFromS3)(oldKey).catch(() => undefined);
        }
        await pool.query(`UPDATE public.events
       SET image_url = NULL, updated_by = $1, updated_at = now()
       WHERE id = $2 AND org_id = $3`, [req.user.id, eventId, req.user.org_id]);
        res.status(200).json({
            success: true,
            data: { event_id: eventId, image_url: null },
        });
    }
    catch (err) {
        console.error('[events] deleteEventImageController error:', err instanceof Error ? err.message : 'unknown');
        sendError(res, 500, 'DELETE_ERROR', 'Unable to delete event image.');
    }
}
async function uploadEventAttachmentController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, 'UNAUTHORIZED', 'Active authenticated user required.');
            return;
        }
        const eventId = req.params?.id;
        if (!eventId) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Event ID is required.');
            return;
        }
        if (!req.file) {
            sendError(res, 400, 'VALIDATION_ERROR', 'No attachment file provided.');
            return;
        }
        if (!ATTACHMENT_MIME_TYPES.has(req.file.mimetype)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Only PDF, JPG, PNG, or WebP attachments are allowed.');
            return;
        }
        if (req.file.size > MAX_ATTACHMENT_BYTES) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Attachment must be under 10 MB.');
            return;
        }
        if (!(0, s3_client_1.isS3Configured)()) {
            sendError(res, 503, 'STORAGE_NOT_CONFIGURED', 'S3 storage is not configured on the server.');
            return;
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const existingRes = await pool.query(`SELECT id, org_id, post_event_attachments FROM public.events WHERE id = $1 LIMIT 1`, [eventId]);
        const eventRow = existingRes.rows[0];
        if (!eventRow) {
            sendError(res, 404, 'EVENT_NOT_FOUND', 'Event not found.');
            return;
        }
        if (eventRow.org_id !== req.user.org_id) {
            sendError(res, 403, 'FORBIDDEN', 'You cannot modify an event from another organization.');
            return;
        }
        const currentAttachments = Array.isArray(eventRow.post_event_attachments)
            ? eventRow.post_event_attachments.map(String)
            : [];
        if (currentAttachments.length >= 20) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Maximum of 20 attachments per event reached.');
            return;
        }
        let body = req.file.buffer;
        let contentType = req.file.mimetype;
        let fileName = sanitizeFilename(req.file.originalname);
        if (IMAGE_MIME_TYPES.has(req.file.mimetype)) {
            try {
                body = await (0, sharp_1.default)(req.file.buffer)
                    .resize({ width: 1600, withoutEnlargement: true })
                    .webp({ quality: 82 })
                    .toBuffer();
                contentType = 'image/webp';
                fileName = fileName.replace(/\.(jpe?g|png|webp)$/i, '') + '.webp';
            }
            catch {
                sendError(res, 400, 'INVALID_IMAGE', 'The uploaded file is not a valid image.');
                return;
            }
        }
        const key = `orgs/${req.user.org_id}/events/${eventId}/attachments/${Date.now()}-${crypto_1.default.randomBytes(4).toString('hex')}-${fileName}`;
        try {
            await (0, s3_client_1.uploadObjectToS3)({ key, body, contentType });
        }
        catch (err) {
            console.error('[s3] Event attachment upload failed:', err instanceof Error ? err.message : 'unknown');
            sendError(res, 502, 'UPLOAD_FAILED', 'Failed to upload attachment to storage.');
            return;
        }
        const nextAttachments = [...currentAttachments, key];
        await pool.query(`UPDATE public.events
       SET post_event_attachments = $1::jsonb, updated_by = $2, updated_at = now()
       WHERE id = $3 AND org_id = $4`, [JSON.stringify(nextAttachments), req.user.id, eventId, req.user.org_id]);
        const resolved = await (0, s3_client_1.resolveEventMediaFields)({ post_event_attachments: nextAttachments });
        res.status(201).json({
            success: true,
            data: {
                event_id: eventId,
                attachment_key: key,
                attachment_url: await (0, s3_client_1.resolveMaybeS3Url)(key),
                post_event_attachments: resolved.post_event_attachments,
            },
        });
    }
    catch (err) {
        console.error('[events] uploadEventAttachmentController error:', err instanceof Error ? err.message : 'unknown');
        sendError(res, 500, 'UPLOAD_ERROR', 'Unable to upload event attachment.');
    }
}
async function deleteEventAttachmentController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, 'UNAUTHORIZED', 'Active authenticated user required.');
            return;
        }
        const eventId = req.params?.id;
        const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
        if (!eventId || !key) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Event ID and attachment key are required.');
            return;
        }
        const expectedPrefix = `orgs/${req.user.org_id}/events/${eventId}/attachments/`;
        if (!key.startsWith(expectedPrefix)) {
            sendError(res, 403, 'FORBIDDEN', 'Invalid attachment key for this event.');
            return;
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const existingRes = await pool.query(`SELECT id, org_id, post_event_attachments FROM public.events WHERE id = $1 LIMIT 1`, [eventId]);
        const eventRow = existingRes.rows[0];
        if (!eventRow) {
            sendError(res, 404, 'EVENT_NOT_FOUND', 'Event not found.');
            return;
        }
        if (eventRow.org_id !== req.user.org_id) {
            sendError(res, 403, 'FORBIDDEN', 'You cannot modify an event from another organization.');
            return;
        }
        const currentAttachments = Array.isArray(eventRow.post_event_attachments)
            ? eventRow.post_event_attachments.map(String)
            : [];
        const nextAttachments = currentAttachments.filter((entry) => entry !== key);
        if ((0, s3_client_1.isS3Configured)()) {
            await (0, s3_client_1.deleteObjectFromS3)(key).catch(() => undefined);
        }
        await pool.query(`UPDATE public.events
       SET post_event_attachments = $1::jsonb, updated_by = $2, updated_at = now()
       WHERE id = $3 AND org_id = $4`, [JSON.stringify(nextAttachments), req.user.id, eventId, req.user.org_id]);
        res.status(200).json({
            success: true,
            data: {
                event_id: eventId,
                deleted_key: key,
                post_event_attachments: nextAttachments,
            },
        });
    }
    catch (err) {
        console.error('[events] deleteEventAttachmentController error:', err instanceof Error ? err.message : 'unknown');
        sendError(res, 500, 'DELETE_ERROR', 'Unable to delete event attachment.');
    }
}
