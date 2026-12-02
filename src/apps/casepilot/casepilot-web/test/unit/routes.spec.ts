import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { providePilotThemes } from '@casepilot/pilot-ui-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_ROUTES } from '../../src/app/app.routes';
import {
  AUTH_PROVIDER_ADAPTER,
  type AuthProviderAdapter,
  type AuthSessionUser,
  type UserProfile,
} from '../../src/core/auth/auth.models';
import { APP_CONFIG, DEFAULT_LOCAL_APP_CONFIG } from '../../src/core/config/app-config';
import { CASEPILOT_THEMES } from '../../src/core/theme/casepilot.theme';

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
  memberships: [],
};

function createStubAdapter(initialUser: AuthSessionUser | null): AuthProviderAdapter {
  return {
    watchAuthState: callback => {
      callback(initialUser);
      return () => {};
    },
    signInWithEmail: () => Promise.resolve(initialUser ?? { uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }),
    signUpWithEmail: () => Promise.resolve(initialUser ?? { uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }),
    signOut: () => Promise.resolve(),
    getIdToken: () => Promise.resolve(initialUser ? 'test-id-token' : null),
  };
}

describe('application routes and auth guards', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it.each(['/', '/auth', '/profile', '/unknown'])('redirects unauthenticated %s to /auth/login via lazy routes', async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(APP_ROUTES),
        provideHttpClient(),
        provideHttpClientTesting(),
        providePilotThemes({ themes: CASEPILOT_THEMES, initialTheme: 'default' }),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        { provide: AUTH_PROVIDER_ADAPTER, useValue: createStubAdapter(null) },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    expect(TestBed.inject(Router).url).toBe('/auth/login');
    expect(harness.routeNativeElement?.textContent).toContain('Inicio de sesión');
    expect(harness.routeNativeElement?.querySelector('form')).not.toBeNull();
    TestBed.inject(HttpTestingController).verify();
  });

  it('hydrates authenticated session via GET /auth/me and redirects away from /auth/login to /profile without calling provision', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(APP_ROUTES),
        provideHttpClient(),
        provideHttpClientTesting(),
        providePilotThemes({ themes: CASEPILOT_THEMES, initialTheme: 'default' }),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        {
          provide: AUTH_PROVIDER_ADAPTER,
          useValue: createStubAdapter({ uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }),
        },
      ],
    });
    const controller = TestBed.inject(HttpTestingController);
    const navigation = RouterTestingHarness.create('/auth/login');
    const meReq = await vi.waitFor(() => controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`));
    expect(meReq.request.method).toBe('GET');
    meReq.flush({ profile: sampleProfile });

    await navigation;
    expect(TestBed.inject(Router).url).toBe('/profile');
    controller.verify();
  });

  it('stays on /auth/login with recovery UI (no redirect loop) if session provisioning cannot complete', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(APP_ROUTES),
        provideHttpClient(),
        provideHttpClientTesting(),
        providePilotThemes({ themes: CASEPILOT_THEMES, initialTheme: 'default' }),
        { provide: APP_CONFIG, useValue: DEFAULT_LOCAL_APP_CONFIG },
        {
          provide: AUTH_PROVIDER_ADAPTER,
          useValue: createStubAdapter({ uid: 'u1', email: 'ada@casepilot.test', emailVerified: true, displayName: 'Ada' }),
        },
      ],
    });
    const controller = TestBed.inject(HttpTestingController);
    const navigation = RouterTestingHarness.create('/profile');
    const meReq = await vi.waitFor(() => controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me`));
    meReq.flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN_ERROR', detail: 'User account is not active.' },
      { status: 403, statusText: 'Forbidden' },
    );
    const provisionReq = await vi.waitFor(() => controller.expectOne(`${DEFAULT_LOCAL_APP_CONFIG.apiBaseUrl}/auth/me/provision`));
    expect(provisionReq.request.method).toBe('POST');
    provisionReq.flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN_ERROR', detail: 'User account is not active.' },
      { status: 403, statusText: 'Forbidden' },
    );

    const harness = await navigation;
    expect(TestBed.inject(Router).url).toBe('/auth/login');
    expect(harness.routeNativeElement?.textContent).toContain('Completar activación de cuenta');
    expect(harness.routeNativeElement?.textContent).toContain('Reintentar activación');
    controller.verify();
  });
});
