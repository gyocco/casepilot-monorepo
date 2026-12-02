import { provideBrowserGlobalErrorListeners, provideZonelessChangeDetection, type ApplicationConfig } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { providePilotThemes } from '@casepilot/pilot-ui-kit';
import { provideCoreAuth } from '../core/auth/provide-core-auth';
import { provideCoreHttp } from '../core/http/provide-core-http';
import { CASEPILOT_THEMES } from '../core/theme/casepilot.theme';
import { APP_ROUTES } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(APP_ROUTES, withInMemoryScrolling({ anchorScrolling: 'enabled' })),
    providePilotThemes({ themes: CASEPILOT_THEMES, initialTheme: 'default' }),
    provideCoreHttp(),
    provideCoreAuth(),
  ],
};
