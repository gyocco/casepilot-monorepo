import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { normalizeHttpError } from '../http/problem-details';
import { AuthSessionApi } from './auth-session.api';
import {
  AUTH_PROVIDER_ADAPTER,
  type AuthSessionUser,
  type AuthStatus,
  type SessionSyncStatus,
  type UserProfile,
} from './auth.models';

interface PendingSessionSync {
  readonly token: symbol;
  readonly uid: string;
  readonly generation: number;
  readonly promise: Promise<UserProfile>;
}

@Injectable({ providedIn: 'root' })
export class AuthFacade {
  private readonly adapter = inject(AUTH_PROVIDER_ADAPTER);
  private readonly sessionApi = inject(AuthSessionApi);
  private readonly destroyRef = inject(DestroyRef);

  private readonly stateStatus = signal<AuthStatus>('loading');
  private readonly stateUser = signal<AuthSessionUser | null>(null);
  private readonly stateProfile = signal<UserProfile | null>(null);
  private readonly stateSessionStatus = signal<SessionSyncStatus>('idle');
  private readonly stateSessionError = signal<string | null>(null);

  private initialized = false;
  private readyResolve: ((authenticated: boolean) => void) | null = null;
  private readonly readyPromise: Promise<boolean>;
  private sessionGeneration = 0;
  private pendingSync: PendingSessionSync | null = null;

  readonly status = this.stateStatus.asReadonly();
  readonly user = this.stateUser.asReadonly();
  readonly profile = this.stateProfile.asReadonly();
  readonly sessionStatus = this.stateSessionStatus.asReadonly();
  readonly sessionError = this.stateSessionError.asReadonly();
  readonly isLoading = computed(() => this.stateStatus() === 'loading');
  readonly isAuthenticated = computed(() => this.stateStatus() === 'authenticated');
  readonly isProvisioned = computed(
    () => this.stateStatus() === 'authenticated'
      && this.stateSessionStatus() === 'ready'
      && this.stateProfile() !== null,
  );
  readonly needsProvisioningRecovery = computed(
    () => this.stateStatus() === 'authenticated'
      && this.stateSessionStatus() === 'error'
      && this.stateProfile() === null,
  );

  constructor() {
    this.readyPromise = new Promise<boolean>(resolve => {
      this.readyResolve = resolve;
    });
    this.initialize();
  }

  private initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    const unsubscribe = this.adapter.watchAuthState(user => {
      const previousUid = this.stateUser()?.uid ?? null;
      if (!user) {
        this.resetSessionState();
        this.stateUser.set(null);
        this.stateStatus.set('unauthenticated');
      } else {
        if (previousUid !== null && previousUid !== user.uid) {
          this.resetSessionState();
        }
        this.stateUser.set(user);
        this.stateStatus.set('authenticated');
      }
      if (this.readyResolve) {
        this.readyResolve(user !== null);
        this.readyResolve = null;
      }
    });
    this.destroyRef.onDestroy(() => unsubscribe());
  }

  waitUntilReady(): Promise<boolean> {
    return this.readyPromise;
  }

  async signInWithEmail(email: string, password: string): Promise<UserProfile> {
    const user = await this.adapter.signInWithEmail(email, password);
    this.applyAuthenticatedUser(user);
    return this.ensureSessionReady();
  }

  async signUpWithEmail(email: string, password: string, displayName: string): Promise<UserProfile> {
    const user = await this.adapter.signUpWithEmail(email, password, displayName);
    this.applyAuthenticatedUser(user);
    return this.runProvision(user.uid);
  }

  async ensureSessionReady(): Promise<UserProfile> {
    const currentUser = this.stateUser();
    if (!currentUser) {
      throw new Error('No hay una sesión autenticada.');
    }
    const existingProfile = this.stateProfile();
    if (existingProfile && this.stateSessionStatus() === 'ready') {
      return existingProfile;
    }
    if (
      this.pendingSync
      && this.pendingSync.uid === currentUser.uid
      && this.pendingSync.generation === this.sessionGeneration
    ) {
      return this.pendingSync.promise;
    }
    return this.runSessionSync(currentUser.uid, () => this.fetchOrRecoverProfile());
  }

  async retryProvisioning(): Promise<UserProfile> {
    const currentUser = this.stateUser();
    if (!currentUser) {
      throw new Error('No hay una sesión autenticada.');
    }
    return this.runProvision(currentUser.uid);
  }

  setProfile(profile: UserProfile): void {
    if (!this.isAuthenticated()) return;
    this.stateProfile.set(profile);
    this.stateSessionStatus.set('ready');
    this.stateSessionError.set(null);
  }

  async signOut(): Promise<void> {
    this.resetSessionState();
    await this.adapter.signOut();
    this.stateUser.set(null);
    this.stateStatus.set('unauthenticated');
  }

  getIdToken(forceRefresh = false): Promise<string | null> {
    return this.adapter.getIdToken(forceRefresh);
  }

  private applyAuthenticatedUser(user: AuthSessionUser): void {
    const previousUid = this.stateUser()?.uid ?? null;
    if (previousUid !== user.uid) {
      this.resetSessionState();
    }
    this.stateUser.set(user);
    this.stateStatus.set('authenticated');
  }

  private resetSessionState(): void {
    this.sessionGeneration += 1;
    this.pendingSync = null;
    this.stateProfile.set(null);
    this.stateSessionStatus.set('idle');
    this.stateSessionError.set(null);
  }

  private runProvision(uid: string): Promise<UserProfile> {
    return this.runSessionSync(uid, async () => {
      const response = await firstValueFrom(this.sessionApi.provisionCurrentUser());
      return response.profile;
    });
  }

  private async fetchOrRecoverProfile(): Promise<UserProfile> {
    try {
      const response = await firstValueFrom(this.sessionApi.getCurrentUserProfile());
      return response.profile;
    } catch (error: unknown) {
      const normalized = normalizeHttpError(error);
      // Recover once if the user authenticated in Firebase (e.g. closed tab mid-signup) but was not yet provisioned in PostgreSQL.
      if (normalized.status === 403) {
        const provisioned = await firstValueFrom(this.sessionApi.provisionCurrentUser());
        return provisioned.profile;
      }
      throw error;
    }
  }

  private runSessionSync(uid: string, loader: () => Promise<UserProfile>): Promise<UserProfile> {
    const generation = this.sessionGeneration;
    const token = Symbol('session-sync');
    this.stateSessionStatus.set('syncing');
    this.stateSessionError.set(null);

    const promise = (async (): Promise<UserProfile> => {
      try {
        const profile = await loader();
        if (this.sessionGeneration !== generation || this.stateUser()?.uid !== uid) {
          throw new Error('La sesión cambió antes de completar la sincronización.');
        }
        this.stateProfile.set(profile);
        this.stateSessionStatus.set('ready');
        this.stateSessionError.set(null);
        return profile;
      } catch (error: unknown) {
        const normalized = normalizeHttpError(error);
        if (this.sessionGeneration === generation && this.stateUser()?.uid === uid) {
          if (normalized.status === 401) {
            await this.signOut();
          } else {
            this.stateProfile.set(null);
            this.stateSessionStatus.set('error');
            this.stateSessionError.set(normalized.message);
          }
        }
        throw new Error(normalized.message);
      } finally {
        if (this.pendingSync?.token === token) {
          this.pendingSync = null;
        }
      }
    })();

    this.pendingSync = { token, uid, generation, promise };
    return promise;
  }
}
