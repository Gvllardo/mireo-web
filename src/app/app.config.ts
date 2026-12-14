import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { provideRouter, withViewTransitions } from '@angular/router';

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
    provideAppInitializer(() => {
      const document = inject(DOCUMENT);
      if (typeof document.startViewTransition !== 'function') {
        document.documentElement.classList.add('no-view-transitions');
      }
    }),
    provideRouter(routes, withViewTransitions({ skipInitialTransition: true })),
    provideHttpClient(
      withNoXsrfProtection(),
      withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor]),
    ),
  ],
};
