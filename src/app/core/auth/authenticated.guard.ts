import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from './auth.service';
import { safeReturnTo } from './navigation';

export const authenticatedGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.initialize().pipe(
    map((status) => {
      if (status === 'authenticated') return true;
      const returnTo = safeReturnTo(state.url) ?? '/negocios';
      return router.createUrlTree([status === 'anonymous' ? '/auth/login' : '/auth/unavailable'], {
        queryParams: { returnTo },
      });
    }),
  );
};
