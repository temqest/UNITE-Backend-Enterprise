import type { NextFunction, Request, Response } from 'express';
import { RequisitionsService } from '../../../../services/requisitions/requisitions.service';
import {
  CreatePublicRequisitionSchema,
  CreateStaffRequisitionSchema,
  ListRequisitionsQuerySchema,
  ReferenceCodeParamSchema,
  RequisitionIdParamSchema,
  TransitionRequisitionSchema,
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

  public async createPublic(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (typeof req.body?.website === 'string' && req.body.website.trim().length > 0) {
        res.status(400).json({
          success: false,
          error: { code: 'SPAM_DETECTED', message: 'Invalid submission.' },
        });
        return;
      }

      const input = CreatePublicRequisitionSchema.parse(req.body);
      const result = await requisitionsService.createPublicRequisition(input);

      if (!result.ok) {
        res.status(result.statusCode).json({
          success: false,
          error: { code: result.code, message: result.message },
        });
        return;
      }

      res.status(201).json({ success: true, data: result.data });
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
}
