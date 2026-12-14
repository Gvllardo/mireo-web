import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { ApiError } from '../http/api-error';
import { BusinessService } from '../businesses/business.service';
import { AuthService } from './auth.service';
import { safeReturnTo } from './navigation';

export const tenantAccessGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const businesses = inject(BusinessService);
  const router = inject(Router);
  const tenantId = route.paramMap.get('tenantId');

  if (!tenantId) return router.parseUrl('/negocios');

  return auth.initialize().pipe(
    switchMap((session) => {
      if (session !== 'authenticated') return of(true);
      const membership = auth.memberships().find(
        (item) => item.tenantId.toLowerCase() === tenantId.toLowerCase(),
      );
      if (!membership) return of(router.parseUrl('/negocios'));
      if (auth.activeTenantId()?.toLowerCase() === tenantId.toLowerCase()) return of(true);

      return businesses.select(tenantId).pipe(
        map(() => true),
        catchError((error: unknown) => {
          if (error instanceof ApiError && error.kind === 'forbidden') {
            return of(router.parseUrl('/negocios'));
          }

          const returnTo = safeReturnTo(state.url) ?? '/negocios';
          return of(router.createUrlTree(['/auth/unavailable'], { queryParams: { returnTo } }));
        }),
      );
    }),
  );
};
