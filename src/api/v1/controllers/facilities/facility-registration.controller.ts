import type { Request, Response } from 'express';
import {
  createAuthIdentityProvider,
  createFacilityRegistrationRepository,
} from '../../../../repositories/factory';
import { FacilityRegistrationService } from '../../../../services/facilities/facility-registration.service';
import type {
  FacilityRegistrationStatus,
  RegisterFacilityInput,
  ReviewFacilityRegistrationInput,
} from '../../../../models/facility_registrations/types';

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role?: {
      type?: string;
      permissions?: string[];
    };
    is_active?: boolean;
  };
}

let facilityServiceInstance: FacilityRegistrationService | null = null;
function getFacilityService(): FacilityRegistrationService {
  if (!facilityServiceInstance) {
    facilityServiceInstance = new FacilityRegistrationService({
      repository: createFacilityRegistrationRepository(),
      authProvider: createAuthIdentityProvider(),
    });
  }
  return facilityServiceInstance;
}

export async function registerFacilityController(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as RegisterFacilityInput;

  const result = await getFacilityService().registerFacility({
    facilityName: body.facilityName,
    facilityType: body.facilityType,
    representativeName: body.representativeName,
    email: body.email,
    password: body.password,
    licenseId: body.licenseId,
  });

  if (result.error || !result.data) {
    res.status(result.error?.statusCode ?? 400).json({
      success: false,
      error: {
        code: result.error?.code ?? 'FACILITY_REGISTRATION_FAILED',
        message: result.error?.message ?? 'Unable to register facility.',
      },
    });
    return;
  }

  res.status(201).json({
    success: true,
    data: result.data,
    message: 'Facility registration received and queued for verification.',
  });
}

export async function listFacilityRegistrationsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const query = (req.query ?? {}) as {
    status?: FacilityRegistrationStatus;
    limit?: number | string;
    offset?: number | string;
  };

  const result = await getFacilityService().listRegistrations({
    status: query.status,
    limit: query.limit !== undefined ? Number(query.limit) : undefined,
    offset: query.offset !== undefined ? Number(query.offset) : undefined,
  });

  if (result.error || !result.data) {
    res.status(result.error?.statusCode ?? 500).json({
      success: false,
      error: {
        code: result.error?.code ?? 'FACILITY_REGISTRATIONS_FETCH_FAILED',
        message: result.error?.message ?? 'Unable to load facility registrations.',
      },
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data,
  });
}

export async function reviewFacilityRegistrationController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user?.id) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
    });
    return;
  }

  const registrationId = String(req.params?.id ?? '');
  const body = (req.body ?? {}) as ReviewFacilityRegistrationInput;

  const result = await getFacilityService().reviewRegistration(registrationId, req.user.id, {
    decision: body.decision,
    rejectionReason: body.rejectionReason,
    organizationCode: body.organizationCode,
  });

  if (result.error || !result.data) {
    res.status(result.error?.statusCode ?? 400).json({
      success: false,
      error: {
        code: result.error?.code ?? 'FACILITY_REVIEW_FAILED',
        message: result.error?.message ?? 'Unable to review facility registration.',
      },
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data,
  });
}
