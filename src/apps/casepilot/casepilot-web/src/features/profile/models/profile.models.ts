export type {
  ProfileEnvelopeResponse,
  UserAccountMembership,
  UserProfile,
} from '../../../core/auth/auth.models';

export interface UpdateProfilePayload {
  readonly version: number;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly displayName?: string | null;
  readonly locale?: string | null;
  readonly timezone?: string | null;
}

export interface BusinessAccountSummary {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly currency: string;
  readonly timezone: string;
  readonly version: number;
}

export interface BusinessAccountEnvelopeResponse {
  readonly item: BusinessAccountSummary;
}

export interface AuthorizationCheckResult {
  readonly allowed: boolean;
  readonly status: number;
  readonly message: string;
}
