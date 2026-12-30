import { getDatabaseConfig } from '../../../../config/database.config';
import { LocalAuthService } from '../../../../services/auth/local-auth.service';
import { DonorService } from '../../../../services/users/donor.service';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  auth_id?: string;
  role?: UserRole;
  is_active?: boolean;
}

interface Request {
  body?: Record<string, unknown>;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  user?: AuthenticatedUser;
}

interface Response {
  status: (code: number) => Response;
  json: (body: unknown) => void;
  setHeader?: (name: string, value: string) => void;
}

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

const donorService = new DonorService(supabaseServer);

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

export async function donorSignupController(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body ?? {};
    const bloodTypeRaw = typeof body.blood_type === 'string'
      ? body.blood_type
      : (typeof body.bloodType === 'string' ? body.bloodType : undefined);

    const dbConfig = getDatabaseConfig();
    if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
      const localAuth = new LocalAuthService();
      const localRes = await localAuth.donorSignup({
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        first_name: String(body.firstName ?? body.first_name ?? ''),
        last_name: String(body.lastName ?? body.last_name ?? ''),
        blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
        phone_number: typeof body.phone_number === 'string'
          ? body.phone_number
          : (typeof body.phoneNumber === 'string' ? body.phoneNumber : undefined),
        province: typeof body.province === 'string' ? body.province : undefined,
        city: typeof body.city === 'string' ? body.city : undefined,
      });

      if (localRes.error || !localRes.data) {
        sendError(res, localRes.error?.statusCode ?? 400, {
          code: localRes.error?.code ?? 'DONOR_SIGNUP_FAILED',
          message: localRes.error?.message ?? 'Failed to create donor signup.',
        });
        return;
      }

      res.status(201).json({ success: true, data: localRes.data });
      return;
    }

    const result = await donorService.donorSignup({
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      first_name: String(body.firstName ?? body.first_name ?? ''),
      last_name: String(body.lastName ?? body.last_name ?? ''),
      blood_type: bloodTypeRaw ? (bloodTypeRaw.toUpperCase() as any) : undefined,
      phone_number: typeof body.phone_number === 'string'
        ? body.phone_number
        : (typeof body.phoneNumber === 'string' ? body.phoneNumber : undefined),
      province: typeof body.province === 'string' ? body.province : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      org_code: typeof body.org_code === 'string'
        ? body.org_code
        : (typeof body.orgCode === 'string' ? body.orgCode : undefined),
    });

    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_SIGNUP_FAILED',
        message: result.error?.message ?? 'Failed to create donor signup.',
        details: result.error?.details,
      });
      return;
    }

    res.status(201).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'DONOR_SIGNUP_ERROR',
      message: 'Unexpected error during donor signup.',
      details: error,
    });
  }
}

export async function getDonorDashboardController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const result = await donorService.getDonorDashboard(req.user.id);
    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_DASHBOARD_FAILED',
        message: result.error?.message ?? 'Failed to load donor dashboard.',
        details: result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'DONOR_DASHBOARD_ERROR',
      message: 'Unexpected error while loading donor dashboard.',
      details: error,
    });
  }
}

export async function getDonorProfileController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const result = await donorService.getDonorProfile(req.user.id);
    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_PROFILE_FETCH_FAILED',
        message: result.error?.message ?? 'Failed to load donor profile.',
        details: result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'DONOR_PROFILE_FETCH_ERROR',
      message: 'Unexpected error while loading donor profile.',
      details: error,
    });
  }
}

export async function updateDonorProfileController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const body = req.body ?? {};
    const result = await donorService.updateDonorProfile(req.user.id, {
      first_name: typeof body.first_name === 'string'
        ? body.first_name
        : (typeof body.firstName === 'string' ? body.firstName : undefined),
      last_name: typeof body.last_name === 'string'
        ? body.last_name
        : (typeof body.lastName === 'string' ? body.lastName : undefined),
      phone_number: typeof body.phone_number === 'string'
        ? body.phone_number
        : (typeof body.phoneNumber === 'string' ? body.phoneNumber : undefined),
      blood_type: typeof body.blood_type === 'string'
        ? (body.blood_type.toUpperCase() as any)
        : (typeof body.bloodType === 'string' ? (body.bloodType.toUpperCase() as any) : undefined),
      province: typeof body.province === 'string' ? body.province : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      health_info: body.health_info && typeof body.health_info === 'object'
        ? (body.health_info as Record<string, unknown>)
        : (body.healthInfo && typeof body.healthInfo === 'object'
          ? (body.healthInfo as Record<string, unknown>)
          : undefined),
    });

    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_PROFILE_UPDATE_FAILED',
        message: result.error?.message ?? 'Failed to update donor profile.',
        details: result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'DONOR_PROFILE_UPDATE_ERROR',
      message: 'Unexpected error while updating donor profile.',
      details: error,
    });
  }
}

export async function activateDonorAccountController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Authentication is required.',
      });
      return;
    }

    const body = req.body ?? {};
    const bloodTypeRaw = typeof body.blood_type === 'string'
      ? body.blood_type
      : (typeof body.bloodType === 'string' ? body.bloodType : undefined);

    const result = await donorService.activateDonorAccount({
      user_id: req.user.id,
      first_name: typeof body.first_name === 'string'
        ? body.first_name
        : (typeof body.firstName === 'string' ? body.firstName : undefined),
      last_name: typeof body.last_name === 'string'
        ? body.last_name
        : (typeof body.lastName === 'string' ? body.lastName : undefined),
      blood_type: bloodTypeRaw ? (bloodTypeRaw.toUpperCase() as any) : undefined,
      phone_number: typeof body.phone_number === 'string'
        ? body.phone_number
        : (typeof body.phoneNumber === 'string' ? body.phoneNumber : undefined),
      province: typeof body.province === 'string' ? body.province : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
    });

    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_ACTIVATION_FAILED',
        message: result.error?.message ?? 'Failed to activate donor account.',
        details: result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'DONOR_ACTIVATION_ERROR',
      message: 'Unexpected error while activating donor account.',
      details: error,
    });
  }
}

export async function listPublicDonorEventsController(req: Request, res: Response): Promise<void> {
  try {
    const query = req.query ?? {};
    const result = await donorService.listPublicEvents({
      search: typeof query.search === 'string' ? query.search : undefined,
      from_date: typeof query.from_date === 'string' ? query.from_date : undefined,
      to_date: typeof query.to_date === 'string' ? query.to_date : undefined,
      type: typeof query.type === 'string' ? query.type : undefined,
      province: typeof query.province === 'string' ? query.province : undefined,
      city: typeof query.city === 'string' ? query.city : undefined,
      availability:
        query.availability === 'open' || query.availability === 'limited' || query.availability === 'all'
          ? query.availability
          : undefined,
      sort:
        query.sort === 'nearest' || query.sort === 'soonest' || query.sort === 'slots'
          ? query.sort
          : undefined,
      lat: query.lat !== undefined && query.lat !== '' ? Number(query.lat) : undefined,
      lng: query.lng !== undefined && query.lng !== '' ? Number(query.lng) : undefined,
      limit: query.limit !== undefined && query.limit !== '' ? Number(query.limit) : undefined,
      offset: query.offset !== undefined && query.offset !== '' ? Number(query.offset) : undefined,
    });

    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_PUBLIC_EVENTS_FAILED',
        message: result.error?.message ?? 'Failed to load donor events.',
      });
      return;
    }

    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    }

    res.status(200).json({
      success: true,
      data: result.data.items,
      pagination: result.data.pagination,
    });
  } catch (error) {
    console.error('[donor] listPublicDonorEventsController error:', error);
    sendError(res, 500, {
      code: 'DONOR_PUBLIC_EVENTS_ERROR',
      message: 'Unexpected error while loading donor events.',
    });
  }
}

export async function applyDonorToEventController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const eventId = req.params?.id ?? req.params?.eventId;
    if (!eventId) {
      sendError(res, 400, {
        code: 'EVENT_ID_REQUIRED',
        message: 'Event id is required.',
      });
      return;
    }

    const body = req.body ?? {};
    const eligibility =
      body.eligibility && typeof body.eligibility === 'object'
        ? (body.eligibility as Record<string, unknown>)
        : undefined;

    const result = await donorService.applyToEventAsDonor(req.user.id, eventId, eligibility);
    if (result.error || !result.data) {
      const statusCode =
        result.error?.code === 'EVENT_FULL'
          ? 409
          : result.error?.code === 'EVENT_NOT_FOUND'
            ? 404
            : 400;
      sendError(res, statusCode, {
        code: result.error?.code ?? 'DONOR_EVENT_APPLY_FAILED',
        message: result.error?.message ?? 'Failed to apply donor to event.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    console.error('[donor] applyDonorToEventController error:', error);
    sendError(res, 500, {
      code: 'DONOR_EVENT_APPLY_ERROR',
      message: 'Unexpected error while applying donor to event.',
    });
  }
}

export async function cancelDonorEventRegistrationController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const eventId = req.params?.id ?? req.params?.eventId;
    if (!eventId) {
      sendError(res, 400, {
        code: 'EVENT_ID_REQUIRED',
        message: 'Event id is required.',
      });
      return;
    }

    const result = await donorService.cancelDonorEventRegistration(req.user.id, eventId);
    if (result.error || !result.data) {
      const statusCode =
        result.error?.code === 'REGISTRATION_NOT_FOUND'
          ? 404
          : result.error?.code === 'REGISTRATION_CANNOT_CANCEL'
            ? 409
            : 400;
      sendError(res, statusCode, {
        code: result.error?.code ?? 'DONOR_EVENT_CANCEL_FAILED',
        message: result.error?.message ?? 'Failed to cancel donor registration.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    console.error('[donor] cancelDonorEventRegistrationController error:', error);
    sendError(res, 500, {
      code: 'DONOR_EVENT_CANCEL_ERROR',
      message: 'Unexpected error while cancelling donor registration.',
    });
  }
}

export async function listDonorRegistrationsController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active donor account is required.',
      });
      return;
    }

    const result = await donorService.listDonorRegistrations(req.user.id);
    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'DONOR_REGISTRATIONS_FAILED',
        message: result.error?.message ?? 'Failed to load donor registrations.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    console.error('[donor] listDonorRegistrationsController error:', error);
    sendError(res, 500, {
      code: 'DONOR_REGISTRATIONS_ERROR',
      message: 'Unexpected error while loading donor registrations.',
    });
  }
}
