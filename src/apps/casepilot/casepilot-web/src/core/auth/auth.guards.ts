import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthFacade } from './auth.facade';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthFacade);
  const router = inject(Router);
  await auth.waitUntilReady();
  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/auth/login']);
  }
  try {
    await auth.ensureSessionReady();
    return true;
  } catch {
    return router.createUrlTree(['/auth/login']);
  }
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthFacade);
  const router = inject(Router);
  await auth.waitUntilReady();
  if (!auth.isAuthenticated()) {
    return true;
  }
  if (auth.needsProvisioningRecovery()) {
    return true;
  }
  try {
    await auth.ensureSessionReady();
    return router.createUrlTree(['/profile']);
  } catch {
    return true;
  }
};
