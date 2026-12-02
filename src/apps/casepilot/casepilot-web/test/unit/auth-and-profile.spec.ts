import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authTokenInterceptor } from '../../src/core/auth/auth-token.interceptor';
import { AuthFacade } from '../../src/core/auth/auth.facade';
import {
  AUTH_PROVIDER_ADAPTER,
  type AuthProviderAdapter,
  type AuthSessionUser,
  type UserProfile,
} from '../../src/core/auth/auth.models';
import { APP_CONFIG, DEFAULT_LOCAL_APP_CONFIG, validateAppConfig } from '../../src/core/config/app-config';
import { normalizeHttpError } from '../../src/core/http/problem-details';
import { ProfileFacade } from '../../src/features/profile/state/profile.facade';

function stubAdapter(
  initialUser: AuthSessionUser | null,
  token: string | null,
): { readonly adapter: AuthProviderAdapter; readonly signOutSpy: ReturnType<typeof vi.fn> } {
  let currentUser = initialUser;
  const signOutSpy = vi.fn(() => {
    currentUser = null;
    return Promise.resolve();
  });
  const adapter: AuthProviderAdapter = {
    watchAuthState: callback => {
      callback(currentUser);
      return () => {};
    },
    signInWithEmail: email => {
      currentUser = { uid: 'u1', email, emailVerified: true, displayName: 'Ada' };
      return Promise.resolve(currentUser);
    },
    signUpWithEmail: (email, _password, displayName) => {
      currentUser = { uid: 'u1', email, emailVerified: false, displayName: displayName || null };
      return Promise.resolve(currentUser);
    },
    signOut: signOutSpy,
    getIdToken: () => Promise.resolve(currentUser ? token : null),
  };
  return { adapter, signOutSpy };
}

const sampleProfile: UserProfile = {
  id: '00000000-0000-4000-8000-000000000010',
  email: 'ada@casepilot.test',
  emailVerifiedAt: '2026-11-20T12:00:00.000Z',
  firstName: 'Ada',
  lastName: 'Lovelace',
  displayName: 'Ada Lovelace',
  locale: 'es',
  timezone: 'UTC',
  status: 'ACTIVE',
  version: 1,
  memberships: [
    {
      memberId: '00000000-0000-4000-8000-000000000020',
      businessAccountId: '00000000-0000-4000-8000-000000000030',
      accountName: 'Ada Workspace',
      accountStatus: 'ACTIVE',
      role: 'OWNER',
      memberStatus: 'ACTIVE',
    },
  ],
};

describe('public config validation and RFC 9457 normalization', () => {
  it('accepts local emulator config and rejects emulator URL in non-local environments', () => {
    expect(validateAppConfig(DEFAULT_LOCAL_APP_CONFIG).authEmulatorUrl).toBe('http://127.0.0.1:9099');
    expect(() => validateAppConfig({
      ...DEFAULT_LOCAL_APP_CONFIG,
      environment: 'development',
      authEmulatorUrl: 'http://127.0.0.1:9099',
    })).toThrow(/only in local/);
    expect(validateAppConfig({
      ...DEFAULT_LOCAL_APP_CONFIG,
      environment: 'development',
      authEmulatorUrl: null,
    }).authEmulatorUrl).toBeNull();
  });

  it('normalizes RFC 9457 Problem Details responses cleanly', () => {
    const error = new HttpErrorResponse({
      status: 403,
      error: {
        type: 'about:blank',
        title: 'Forbidden',
        status: 403,
        code: 'FORBIDDEN_ERROR',
        detail: 'You do not have access to this business account.',
      },
    });
    const info = normalizeHttpError(error);
    expect(info.status).toBe(403);
    expect(info.code).toBe('FORBIDDEN_ERROR');
    expect(info.message).toContain('do not have access');
  });
});

describe('authTokenInterceptor, AuthFacade provisioning and ProfileFacade', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('attaches Bearer token only to configured API origin and never to external origins', async () => {
    const { adapter } = stubAdapter({ uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);

    const apiPromise = firstValueFrom(http.get(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`));
    await Promise.resolve();
    const apiReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`);
    expect(apiReq.request.headers.get('Authorization')).toBe('Bearer firebase-jwt-token');
    apiReq.flush({ profile: sampleProfile });
    await apiPromise;

    const extPromise = firstValueFrom(http.get('https://external.example.test/public'));
    const extReq = controller.expectOne('https://external.example.test/public');
    expect(extReq.request.headers.has('Authorization')).toBe(false);
    extReq.flush({ ok: true });
    await extPromise;
    controller.verify();
  });

  it('provisions immediately during sign-up via POST /auth/me/provision and caches profile for subsequent navigation', async () => {
    const { adapter } = stubAdapter(null, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });
    const auth = TestBed.inject(AuthFacade);
    const controller = TestBed.inject(HttpTestingController);

    const signUpPromise = auth.signUpWithEmail('ada@casepilot.test', 'Password123!', 'Ada Lovelace');
    await Promise.resolve();
    await Promise.resolve();
    const provisionReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me/provision`);
    expect(provisionReq.request.method).toBe('POST');
    expect(provisionReq.request.headers.get('Authorization')).toBe('Bearer firebase-jwt-token');
    provisionReq.flush({ profile: sampleProfile, provisioned: true });

    const profile = await signUpPromise;
    expect(profile.email).toBe('ada@casepilot.test');
    expect(auth.isProvisioned()).toBe(true);
    expect(auth.needsProvisioningRecovery()).toBe(false);

    // Subsequent ensureSessionReady reuses cached profile without extra HTTP requests.
    const cached = await auth.ensureSessionReady();
    expect(cached.id).toBe(sampleProfile.id);
    controller.verify();
  });

  it('hydrates returning users on sign-in with pure GET /auth/me without calling POST /auth/me/provision', async () => {
    const { adapter } = stubAdapter(null, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });
    const auth = TestBed.inject(AuthFacade);
    const controller = TestBed.inject(HttpTestingController);

    const signInPromise = auth.signInWithEmail('ada@casepilot.test', 'Password123!');
    await Promise.resolve();
    await Promise.resolve();
    const meReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`);
    expect(meReq.request.method).toBe('GET');
    meReq.flush({ profile: sampleProfile });

    const profile = await signInPromise;
    expect(profile.id).toBe(sampleProfile.id);
    expect(auth.isProvisioned()).toBe(true);
    controller.verify();
  });

  it('recovers interrupted sign-up when Firebase is authenticated but PostgreSQL identity is missing', async () => {
    const { adapter } = stubAdapter({ uid: 'u1', email: 'ada@casepilot.test', emailVerified: false, displayName: 'Ada' }, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });
    const auth = TestBed.inject(AuthFacade);
    const controller = TestBed.inject(HttpTestingController);

    // Two concurrent ensureSessionReady calls should deduplicate into a single HTTP flow.
    const p1 = auth.ensureSessionReady();
    const p2 = auth.ensureSessionReady();
    const meReq = await vi.waitFor(() => controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`));
    expect(meReq.request.method).toBe('GET');
    meReq.flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN_ERROR', detail: 'Authenticated identity is not provisioned in CasePilot.' },
      { status: 403, statusText: 'Forbidden' },
    );

    const provisionReq = await vi.waitFor(() => controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me/provision`));
    expect(provisionReq.request.method).toBe('POST');
    provisionReq.flush({ profile: sampleProfile, provisioned: true });

    const [first, second] = await Promise.all([p1, p2]);
    expect(first.id).toBe(sampleProfile.id);
    expect(second.id).toBe(sampleProfile.id);
    expect(auth.isProvisioned()).toBe(true);
    controller.verify();
  });

  it('exposes retryable recovery state when API provisioning fails during sign-up, and signs out cleanly on 401', async () => {
    const { adapter, signOutSpy } = stubAdapter(null, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });
    const auth = TestBed.inject(AuthFacade);
    const controller = TestBed.inject(HttpTestingController);

    const signUpPromise = auth.signUpWithEmail('ada@casepilot.test', 'Password123!', 'Ada Lovelace');
    await Promise.resolve();
    await Promise.resolve();
    const failedProvision = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me/provision`);
    failedProvision.flush(
      { type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'UNEXPECTED_ERROR', detail: 'API temporarily unavailable.' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    await expect(signUpPromise).rejects.toThrow(/temporarily unavailable/i);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.needsProvisioningRecovery()).toBe(true);
    expect(auth.profile()).toBeNull();

    // Explicit retry completes provisioning cleanly.
    const retryPromise = auth.retryProvisioning();
    await Promise.resolve();
    const retryReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me/provision`);
    retryReq.flush({ profile: sampleProfile, provisioned: true });
    await retryPromise;
    expect(auth.isProvisioned()).toBe(true);
    expect(auth.needsProvisioningRecovery()).toBe(false);

    // Force a 401 on a fresh uncached session sync -> signs out automatically.
    await auth.signOut();
    expect(signOutSpy).toHaveBeenCalledTimes(1);
    const reSignIn = auth.signInWithEmail('ada@casepilot.test', 'Password123!');
    await Promise.resolve();
    await Promise.resolve();
    const revokedReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`);
    revokedReq.flush(
      { type: 'about:blank', title: 'Unauthorized', status: 401, code: 'UNAUTHORIZED_ERROR', detail: 'Token revoked.' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(reSignIn).rejects.toThrow(/revoked/i);
    expect(auth.isAuthenticated()).toBe(false);
    expect(signOutSpy).toHaveBeenCalledTimes(2);
    controller.verify();
  });

  it('ProfileFacade reads hydrated profile without provisioning, reloads via GET /auth/me, saves changes and checks 200/403 accounts', async () => {
    const { adapter } = stubAdapter({ uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }, 'firebase-jwt-token');
    TestBed.configureTestingModule({
      providers: [
        ProfileFacade,
        provideRouter([{ path: 'auth/login', children: [] }]),
        provideHttpClient(withInterceptors([authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: adapter },
      ],
    });

    const auth = TestBed.inject(AuthFacade);
    const facade = TestBed.inject(ProfileFacade);
    const controller = TestBed.inject(HttpTestingController);

    // Pre-hydrate via core/auth; ProfileFacade.load() must use it directly without calling /auth/me/provision.
    auth.setProfile(sampleProfile);
    await facade.load();
    expect(facade.profile()?.email).toBe('ada@casepilot.test');
    expect(facade.profile()?.memberships.length).toBe(1);

    // Explicit reload uses pure GET /auth/me.
    const reloadPromise = facade.reload();
    await Promise.resolve();
    const reloadReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`);
    expect(reloadReq.request.method).toBe('GET');
    reloadReq.flush({ profile: sampleProfile });
    await reloadPromise;

    facade.firstName.set('Augusta');
    const savePromise = facade.save();
    await Promise.resolve();
    const patchReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`);
    expect(patchReq.request.method).toBe('PATCH');
    patchReq.flush({ profile: { ...sampleProfile, firstName: 'Augusta', version: 2 } });
    await savePromise;
    expect(facade.profile()?.version).toBe(2);
    expect(auth.profile()?.version).toBe(2);

    const allowedPromise = facade.verifyAuthorizedAccount(sampleProfile.memberships[0]!.businessAccountId);
    await Promise.resolve();
    const accReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/business-accounts/${sampleProfile.memberships[0]!.businessAccountId}`);
    accReq.flush({ item: { id: sampleProfile.memberships[0]!.businessAccountId, name: 'Ada Workspace', status: 'ACTIVE', currency: 'USD', timezone: 'UTC', version: 1 } });
    await allowedPromise;
    expect(facade.authzResult()?.allowed).toBe(true);
    expect(facade.authzResult()?.status).toBe(200);

    const forbiddenPromise = facade.verifyForbiddenAccount();
    await Promise.resolve();
    const foreignReq = controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/business-accounts/00000000-0000-4000-8000-000000000999`);
    foreignReq.flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN_ERROR', detail: 'You do not have access to this business account.' },
      { status: 403, statusText: 'Forbidden' },
    );
    await forbiddenPromise;
    expect(facade.authzResult()?.allowed).toBe(false);
    expect(facade.authzResult()?.status).toBe(403);

    await facade.signOut();
    expect(TestBed.inject(Router).url).toBe('/auth/login');
    expect(auth.profile()).toBeNull();
    controller.verify();
  });
});
