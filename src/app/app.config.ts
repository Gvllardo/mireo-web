import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import {
  apiErrorInterceptor,
  credentialsInterceptor,
  csrfInterceptor,
} from './core/http/api.interceptors';
import { routes } from './app.routes';
import { ConfirmationLinkService } from './core/auth/confirmation-link.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => inject(ConfirmationLinkService).initialize()),
    provideRouter(routes),
    provideHttpClient(
      withNoXsrfProtection(),
      withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
    ),
  ],
};
