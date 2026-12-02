import { InjectionToken } from '@angular/core';

export interface AuthSessionUser {
  readonly uid: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly displayName: string | null;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type SessionSyncStatus = 'idle' | 'syncing' | 'ready' | 'error';

export interface UserAccountMembership {
  readonly memberId: string;
  readonly businessAccountId: string;
  readonly accountName: string;
  readonly accountStatus: string;
  readonly role: string;
  readonly memberStatus: string;
}

export interface UserProfile {
  readonly id: string;
  readonly email: string;
  readonly emailVerifiedAt: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly displayName: string | null;
  readonly locale: string | null;
  readonly timezone: string | null;
  readonly status: string;
  readonly version: number;
  readonly memberships: readonly UserAccountMembership[];
}

export interface ProvisionProfileResponse {
  readonly profile: UserProfile;
  readonly provisioned: boolean;
}

export interface ProfileEnvelopeResponse {
  readonly profile: UserProfile;
}

export interface AuthProviderAdapter {
  watchAuthState(callback: (user: AuthSessionUser | null) => void): () => void;
  signInWithEmail(email: string, password: string): Promise<AuthSessionUser>;
  signUpWithEmail(email: string, password: string, displayName: string): Promise<AuthSessionUser>;
  signOut(): Promise<void>;
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
}

export const AUTH_PROVIDER_ADAPTER = new InjectionToken<AuthProviderAdapter>('CASEPILOT_AUTH_PROVIDER_ADAPTER');
