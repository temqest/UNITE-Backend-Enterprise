import type { NextFunction, Request, Response } from 'express';
import { verifyTurnstileToken } from '../../../../lib/security/turnstile';
import { RequisitionsService } from '../../../../services/requisitions/requisitions.service';
import {
  BlocklistIdParamSchema,
  CreateBlocklistEntrySchema,
  CreatePublicRequisitionSchema,
  CreateStaffRequisitionSchema,
  ListRequisitionsQuerySchema,
  ReferenceCodeParamSchema,
  RequestProofUploadUrlSchema,
  RequisitionIdParamSchema,
  ResendRequisitionOtpSchema,
  TransitionRequisitionSchema,
  VerifyRequisitionOtpSchema,
} from '../../validators/requisitions/requisitions.validator';

const requisitionsService = new RequisitionsService();

type AuthRequest = Request & {
  user?: {
    id?: string;
    org_id?: string;
    email?: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
  };
};

function getActorName(user?: AuthRequest['user']): string {
  if (!user) return 'Blood Center Staff';
  const combined = `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim();
  return user.full_name?.trim() || combined || user.email || 'Blood Center Staff';
}

export class RequisitionsController {
  public async listPublicFacilities(
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const facilities = await requisitionsService.listPublicFacilities();
      res.status(200).json({ success: true, data: facilities });
    } catch (error) {
      next(error);
    }
  }

  public async requestProofUploadUrl(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const input = RequestProofUploadUrlSchema.parse(req.body);
      const result = await requisitionsService.createProofUploadUrl(input);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public async createPublic(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (typeof req.body?.website === 'string' && req.body.website.trim().length > 0) {
        res.status(400).json({
          success: false,
          error: { code: 'SPAM_DETECTED', message: 'Invalid submission.' },
        });
        return;
      }

      const input = CreatePublicRequisitionSchema.parse(req.body);

      // Submit timing check: bots typically submit in < 2.5s
      if (
        typeof input.formStartedAt === 'number' &&
        Date.now() - input.formStartedAt < 2500
      ) {
        res.status(400).json({
          success: false,
          error: {
            code: 'SPAM_DETECTED',
            message: 'Submission too fast. Please review your details and try again.',
          },
        });
        return;
      }

      // Optional Cloudflare Turnstile verification
      const turnstile = await verifyTurnstileToken(input.turnstileToken, req.ip);
      if (!turnstile.ok) {
        res.status(403).json({
          success: false,
          error: {
            code: 'CAPTCHA_FAILED',
            message: turnstile.reason || 'Anti-bot verification failed.',
          },
        });
        return;
      }

      const result = await requisitionsService.createPublicRequisition(input, {
        clientIp: req.ip,
        authenticatedUserId: req.user?.id,
        authenticatedUserEmail: req.user?.email,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({
          success: false,
          error: {
            code: result.code,
            message: result.message,
            ...(result.existingReferenceCode
              ? { existingReferenceCode: result.existingReferenceCode }
              : {}),
          },
        });
        return;
      }

      res.status(201).json({ success: true, data: result.data });
    } catch (error) {
      next(error);
    }
  }

  public async verifyPublicOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const input = VerifyRequisitionOtpSchema.parse(req.body);
      const result = await requisitionsService.verifyPublicOtp(input);
      if (!result.ok) {
        const status =
          result.code === 'NOT_FOUND'
            ? 404
            : result.code === 'OTP_LOCKED'
              ? 429
              : 400;
        res.status(status).json({
          success: false,
          error: { code: result.code, message: result.message },
        });
        return;
      }

      res.status(200).json({ success: true, data: result.data });
    } catch (error) {
      next(error);
    }
  }

  public async resendPublicOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { referenceCode } = ResendRequisitionOtpSchema.parse(req.body);
      const result = await requisitionsService.resendPublicOtp(referenceCode);
      if (!result.ok) {
        res.status(result.statusCode).json({
          success: false,
          error: { code: result.code, message: result.message },
        });
        return;
      }

      res.status(200).json({ success: true, data: { message: result.message } });
    } catch (error) {
      next(error);
    }
  }

  public async trackPublic(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { referenceCode } = ReferenceCodeParamSchema.parse(req.params);
      const record = await requisitionsService.trackByReferenceCode(referenceCode.toUpperCase());

      if (!record) {
        res.status(404).json({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: `Requisition ${referenceCode.toUpperCase()} was not found.`,
          },
        });
        return;
      }

      res.status(200).json({ success: true, data: record });
    } catch (error) {
      next(error);
    }
  }

  public async listStaff(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      if (!orgId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const query = ListRequisitionsQuerySchema.parse(req.query);
      const result = await requisitionsService.listStaffRequisitions(orgId, query);

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public async getSummary(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      if (!orgId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const summary = await requisitionsService.getSummaryCounts(orgId);
      res.status(200).json({ success: true, data: summary });
    } catch (error) {
      next(error);
    }
  }

  public async createStaff(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      const actorId = req.user?.id;
      if (!orgId || !actorId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const input = CreateStaffRequisitionSchema.parse(req.body);
      const record = await requisitionsService.createStaffRequisition({
        orgId,
        actorId,
        actorName: getActorName(req.user),
        input,
      });

      res.status(201).json({ success: true, data: record });
    } catch (error) {
      next(error);
    }
  }

  public async transition(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      const actorId = req.user?.id;
      if (!orgId || !actorId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const { id } = RequisitionIdParamSchema.parse(req.params);
      const input = TransitionRequisitionSchema.parse(req.body);

      const result = await requisitionsService.transitionStatus({
        id,
        orgId,
        actorId,
        actorName: getActorName(req.user),
        input,
      });

      if (!result.ok) {
        const status =
          result.code === 'NOT_FOUND'
            ? 404
            : result.code === 'INSUFFICIENT_STOCK'
              ? 409
              : 400;
        res.status(status).json({
          success: false,
          error: { code: result.code, message: result.message },
        });
        return;
      }

      res.status(200).json({ success: true, data: result.record });
    } catch (error) {
      next(error);
    }
  }

  public async listBlocklist(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      if (!orgId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const entries = await requisitionsService.listBlocklist(orgId);
      res.status(200).json({ success: true, data: entries });
    } catch (error) {
      next(error);
    }
  }

  public async addBlocklistEntry(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      const actorId = req.user?.id;
      if (!orgId || !actorId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const input = CreateBlocklistEntrySchema.parse(req.body);
      const entry = await requisitionsService.addBlocklistEntry({ orgId, actorId, input });
      res.status(201).json({ success: true, data: entry });
    } catch (error) {
      next(error);
    }
  }

  public async deleteBlocklistEntry(
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const orgId = req.user?.org_id;
      if (!orgId) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
        });
        return;
      }

      const { id } = BlocklistIdParamSchema.parse(req.params);
      const removed = await requisitionsService.deleteBlocklistEntry(orgId, id);
      if (!removed) {
        res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Blocklist entry not found.' },
        });
        return;
      }

      res.status(200).json({ success: true, data: { id } });
    } catch (error) {
      next(error);
    }
  }
}
