import crypto from 'crypto';
import sharp from 'sharp';
import { type Request, type Response } from 'express';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createStaffRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import {
  attachS3ProfilePictureUrls,
  deleteObjectFromS3,
  isS3Configured,
  isS3ObjectKey,
  uploadObjectToS3,
} from '../../../../lib/storage/s3.client';
import {
  uploadProfilePictureService,
  deleteProfilePictureService,
  attachSignedProfileUrls,
} from '../../../../services/users/profile-picture.service';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  org_id?: string;
  is_active?: boolean;
  role?: UserRole;
}

interface CustomRequest extends Request {
  user?: AuthenticatedUser;
  file?: Express.Multer.File;
}

function sendError(
  res: Response,
  statusCode: number,
  error: { code: string; message: string; details?: unknown }
): void {
  res.status(statusCode).json({ success: false, error });
}

function canEditProfilePicture(
  actor: AuthenticatedUser,
  targetUserId: string,
  targetRole: string
): boolean {
  const actorRole = actor.role?.type ?? '';
  if (targetUserId === actor.id) return true;
  if (actorRole === 'super_admin') return true;
  if (actorRole === 'admin') return targetRole !== 'admin' && targetRole !== 'super_admin';
  if (actorRole === 'coordinator') return targetRole === 'stakeholder';
  return false;
}

export async function uploadProfilePictureController(
  req: CustomRequest,
  res: Response
): Promise<void> {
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

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createStaffRepository();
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

      const targetRole =
        typeof targetRes.data.role === 'string'
          ? targetRes.data.role
          : String(targetRes.data.role?.type ?? '');

      if (!canEditProfilePicture(req.user, targetUserId, targetRole)) {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'You do not have permission to update this profile.',
        });
        return;
      }

      let processedBuffer: Buffer;
      try {
        processedBuffer = await sharp(req.file.buffer)
          .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      } catch {
        sendError(res, 400, {
          code: 'INVALID_IMAGE',
          message: 'The provided file is not a valid image or could not be processed.',
        });
        return;
      }

      if (!isS3Configured()) {
        sendError(res, 503, {
          code: 'STORAGE_NOT_CONFIGURED',
          message: 'S3 storage is not configured on the server.',
        });
        return;
      }

      const oldPath =
        typeof targetRes.data.profile_picture_path === 'string'
          ? targetRes.data.profile_picture_path
          : null;
      const objectKey = `orgs/${req.user.org_id}/users/${targetUserId}/avatar-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.webp`;

      try {
        await uploadObjectToS3({
          key: objectKey,
          body: processedBuffer,
          contentType: 'image/webp',
          cacheControl: 'private, max-age=31536000',
        });
      } catch (s3Error) {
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
        await deleteObjectFromS3(objectKey).catch(() => undefined);
        sendError(res, 400, {
          code: updateRes.error?.code ?? 'UPLOAD_FAILED',
          message: updateRes.error?.message ?? 'Failed to save profile picture.',
        });
        return;
      }

      if (oldPath && isS3ObjectKey(oldPath) && oldPath !== objectKey) {
        deleteObjectFromS3(oldPath).catch((err) => {
          console.error('[s3] Failed to delete old profile picture:', err instanceof Error ? err.message : 'unknown');
        });
      }

      const signed = await attachS3ProfilePictureUrls(updateRes.data as any);
      res.status(200).json({ success: true, data: signed });
      return;
    }

    const { data: targetUser, error: targetError } = await supabaseServer
      .from('users')
      .select('id, org_id, role')
      .eq('id', targetUserId)
      .single<any>();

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

    const result = await uploadProfilePictureService(
      targetUserId,
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );

    if (!result.success) {
      sendError(res, 400, result.error as any);
      return;
    }

    const finalData = await attachSignedProfileUrls(result.data as any);
    res.status(200).json({ success: true, data: finalData });
  } catch (error) {
    sendError(res, 500, {
      code: 'UPLOAD_ERROR',
      message: 'Unable to upload profile picture. Please try again.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function deleteProfilePictureController(
  req: CustomRequest,
  res: Response
): Promise<void> {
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

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createStaffRepository();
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

      const targetRole =
        typeof targetRes.data.role === 'string'
          ? targetRes.data.role
          : String(targetRes.data.role?.type ?? '');

      if (!canEditProfilePicture(req.user, targetUserId, targetRole)) {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'You do not have permission to update this profile.',
        });
        return;
      }

      const oldPath =
        typeof targetRes.data.profile_picture_path === 'string'
          ? targetRes.data.profile_picture_path
          : null;

      if (oldPath && isS3ObjectKey(oldPath) && isS3Configured()) {
        try {
          await deleteObjectFromS3(oldPath);
        } catch (s3Error) {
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

    const { data: targetUser, error: targetError } = await supabaseServer
      .from('users')
      .select('id, org_id, role')
      .eq('id', targetUserId)
      .single<any>();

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

    const result = await deleteProfilePictureService(targetUserId);
    if (!result.success) {
      sendError(res, 400, result.error as any);
      return;
    }

    const finalData = await attachSignedProfileUrls(result.data as any);
    res.status(200).json({ success: true, data: finalData });
  } catch (error) {
    sendError(res, 500, {
      code: 'DELETE_ERROR',
      message: 'Unable to delete profile picture. Please try again.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}
