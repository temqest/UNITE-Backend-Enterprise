export type FacilityType = 'Hospital' | 'Blood Center' | 'Clinic';

export type FacilityRegistrationStatus = 'pending_verification' | 'approved' | 'rejected';

export interface FacilityRegistrationRow {
  id: string;
  auth_user_id: string | null;
  organization_id: string | null;
  facility_name: string;
  facility_type: FacilityType;
  representative_name: string;
  contact_email: string;
  license_id: string;
  status: FacilityRegistrationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface RegisterFacilityInput {
  facilityName: string;
  facilityType: FacilityType;
  representativeName: string;
  email: string;
  password: string;
  licenseId: string;
}

export interface ReviewFacilityRegistrationInput {
  decision: 'approve' | 'reject';
  rejectionReason?: string;
  organizationCode?: string;
}
