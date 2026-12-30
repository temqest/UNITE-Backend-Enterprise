"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadProfilePictureController = uploadProfilePictureController;
exports.deleteProfilePictureController = deleteProfilePictureController;
const crypto_1 = __importDefault(require("crypto"));
const sharp_1 = __importDefault(require("sharp"));
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const s3_client_1 = require("../../../../lib/storage/s3.client");
const profile_picture_service_1 = require("../../../../services/users/profile-picture.service");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function canEditProfilePicture(actor, targetUserId, targetRole) {
    const actorRole = actor.role?.type ?? '';
    if (targetUserId === actor.id)
        return true;
    if (actorRole === 'super_admin')
        return true;
    if (actorRole === 'admin')
        return targetRole !== 'admin' && targetRole !== 'super_admin';
    if (actorRole === 'coordinator')
        return targetRole === 'stakeholder';
    return false;
}
async function uploadProfilePictureController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user required.',
            });
            return;
        }
        const targetUserId = req.params?.id;
        if (!targetUserId || typeof targetUserId !== 'string') {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'User ID is required.',
            });
            return;
        }
        if (!req.file) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'No file provided.',
            });
            return;
        }
        const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!allowedMimeTypes.includes(req.file.mimetype)) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Only JPG, PNG, or WebP images are allowed.',
            });
            return;
        }
        if (req.file.size > 5 * 1024 * 1024) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Image must be under 5 MB.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createStaffRepository)();
            const targetRes = await repo.findUserById(targetUserId);
            if (targetRes.error || !targetRes.data) {
                sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'User not found.' });
                return;
            }
            if (targetRes.data.org_id !== req.user.org_id) {
                sendError(res, 403, {
                    code: 'UNAUTHORIZED_ACCESS',
                    message: 'You do not have permission to access this resource. It belongs to another organization.',
                });
                return;
            }
            const targetRole = typeof targetRes.data.role === 'string'
                ? targetRes.data.role
                : String(targetRes.data.role?.type ?? '');
            if (!canEditProfilePicture(req.user, targetUserId, targetRole)) {
                sendError(res, 403, {
                    code: 'FORBIDDEN',
                    message: 'You do not have permission to update this profile.',
                });
                return;
            }
            let processedBuffer;
            try {
                processedBuffer = await (0, sharp_1.default)(req.file.buffer)
                    .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
                    .webp({ quality: 80 })
                    .toBuffer();
            }
            catch {
                sendError(res, 400, {
                    code: 'INVALID_IMAGE',
                    message: 'The provided file is not a valid image or could not be processed.',
                });
                return;
            }
            if (!(0, s3_client_1.isS3Configured)()) {
                sendError(res, 503, {
                    code: 'STORAGE_NOT_CONFIGURED',
                    message: 'S3 storage is not configured on the server.',
                });
                return;
            }
            const oldPath = typeof targetRes.data.profile_picture_path === 'string'
                ? targetRes.data.profile_picture_path
                : null;
            const objectKey = `orgs/${req.user.org_id}/users/${targetUserId}/avatar-${Date.now()}-${crypto_1.default.randomBytes(4).toString('hex')}.webp`;
            try {
                await (0, s3_client_1.uploadObjectToS3)({
                    key: objectKey,
                    body: processedBuffer,
                    contentType: 'image/webp',
                    cacheControl: 'private, max-age=31536000',
                });
            }
            catch (s3Error) {
                console.error('[s3] Profile picture upload failed:', s3Error instanceof Error ? s3Error.message : 'unknown');
                sendError(res, 502, {
                    code: 'UPLOAD_FAILED',
                    message: 'Failed to upload profile picture to storage.',
                });
                return;
            }
            const updateRes = await repo.updateProfilePicture({
                userId: targetUserId,
                orgId: req.user.org_id,
                path: objectKey,
                dataUrl: null,
            });
            if (updateRes.error || !updateRes.data) {
                await (0, s3_client_1.deleteObjectFromS3)(objectKey).catch(() => undefined);
                sendError(res, 400, {
                    code: updateRes.error?.code ?? 'UPLOAD_FAILED',
                    message: updateRes.error?.message ?? 'Failed to save profile picture.',
                });
                return;
            }
            if (oldPath && (0, s3_client_1.isS3ObjectKey)(oldPath) && oldPath !== objectKey) {
                (0, s3_client_1.deleteObjectFromS3)(oldPath).catch((err) => {
                    console.error('[s3] Failed to delete old profile picture:', err instanceof Error ? err.message : 'unknown');
                });
            }
            const signed = await (0, s3_client_1.attachS3ProfilePictureUrls)(updateRes.data);
            res.status(200).json({ success: true, data: signed });
            return;
        }
        const { data: targetUser, error: targetError } = await supabase_client_1.supabaseServer
            .from('users')
            .select('id, org_id, role')
            .eq('id', targetUserId)
            .single();
        if (targetError || !targetUser) {
            sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'User not found.' });
            return;
        }
        if (targetUser.org_id !== req.user.org_id) {
            sendError(res, 403, {
                code: 'UNAUTHORIZED_ACCESS',
                message: 'You do not have permission to access this resource. It belongs to another organization.',
            });
            return;
        }
        const targetRoleObj = typeof targetUser.role === 'string' ? targetUser.role : targetUser.role?.type;
        if (!canEditProfilePicture(req.user, targetUserId, String(targetRoleObj ?? ''))) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to update this profile.',
            });
            return;
        }
        const result = await (0, profile_picture_service_1.uploadProfilePictureService)(targetUserId, req.file.buffer, req.file.mimetype, req.file.originalname);
        if (!result.success) {
            sendError(res, 400, result.error);
            return;
        }
        const finalData = await (0, profile_picture_service_1.attachSignedProfileUrls)(result.data);
        res.status(200).json({ success: true, data: finalData });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'UPLOAD_ERROR',
            message: 'Unable to upload profile picture. Please try again.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function deleteProfilePictureController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user required.',
            });
            return;
        }
        const targetUserId = req.params?.id;
        if (!targetUserId || typeof targetUserId !== 'string') {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'User ID is required.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createStaffRepository)();
            const targetRes = await repo.findUserById(targetUserId);
            if (targetRes.error || !targetRes.data) {
                sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'User not found.' });
                return;
            }
            if (targetRes.data.org_id !== req.user.org_id) {
                sendError(res, 403, {
                    code: 'UNAUTHORIZED_ACCESS',
                    message: 'You do not have permission to access this resource. It belongs to another organization.',
                });
                return;
            }
            const targetRole = typeof targetRes.data.role === 'string'
                ? targetRes.data.role
                : String(targetRes.data.role?.type ?? '');
            if (!canEditProfilePicture(req.user, targetUserId, targetRole)) {
                sendError(res, 403, {
                    code: 'FORBIDDEN',
                    message: 'You do not have permission to update this profile.',
                });
                return;
            }
            const oldPath = typeof targetRes.data.profile_picture_path === 'string'
                ? targetRes.data.profile_picture_path
                : null;
            if (oldPath && (0, s3_client_1.isS3ObjectKey)(oldPath) && (0, s3_client_1.isS3Configured)()) {
                try {
                    await (0, s3_client_1.deleteObjectFromS3)(oldPath);
                }
                catch (s3Error) {
                    console.error('[s3] Profile picture delete failed:', s3Error instanceof Error ? s3Error.message : 'unknown');
                    sendError(res, 502, {
                        code: 'DELETE_FAILED',
                        message: 'Failed to delete profile picture from storage.',
                    });
                    return;
                }
            }
            const delRes = await repo.deleteProfilePicture({
                userId: targetUserId,
                orgId: req.user.org_id,
            });
            if (delRes.error || !delRes.data) {
                sendError(res, 400, {
                    code: delRes.error?.code ?? 'DELETE_FAILED',
                    message: delRes.error?.message ?? 'Failed to delete profile picture.',
                });
                return;
            }
            res.status(200).json({ success: true, data: delRes.data });
            return;
        }
        const { data: targetUser, error: targetError } = await supabase_client_1.supabaseServer
            .from('users')
            .select('id, org_id, role')
            .eq('id', targetUserId)
            .single();
        if (targetError || !targetUser) {
            sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'User not found.' });
            return;
        }
        if (targetUser.org_id !== req.user.org_id) {
            sendError(res, 403, {
                code: 'UNAUTHORIZED_ACCESS',
                message: 'You do not have permission to access this resource. It belongs to another organization.',
            });
            return;
        }
        const targetRoleObj = typeof targetUser.role === 'string' ? targetUser.role : targetUser.role?.type;
        if (!canEditProfilePicture(req.user, targetUserId, String(targetRoleObj ?? ''))) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to update this profile.',
            });
            return;
        }
        const result = await (0, profile_picture_service_1.deleteProfilePictureService)(targetUserId);
        if (!result.success) {
            sendError(res, 400, result.error);
            return;
        }
        const finalData = await (0, profile_picture_service_1.attachSignedProfileUrls)(result.data);
        res.status(200).json({ success: true, data: finalData });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'DELETE_ERROR',
            message: 'Unable to delete profile picture. Please try again.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
