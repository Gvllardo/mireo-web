import { CurrentUser } from './auth.service';

export function safeReturnTo(value: string | null): string | null {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u001f]/.test(value)
  ) {
    return null;
  }
  try {
    const url = new URL(value, 'https://mireo.invalid');
    if (url.origin !== 'https://mireo.invalid' || url.hash) return null;
    if (
      url.pathname !== '/negocios' &&
      !url.pathname.startsWith('/negocios/') &&
      !url.pathname.startsWith('/app/')
    ) {
      return null;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

export function sessionDestination(user: CurrentUser, returnTo: string | null): string {
  const safe = safeReturnTo(returnTo);
  if (safe?.split('?')[0] === '/negocios' || safe?.split('?')[0].startsWith('/negocios/')) {
    return safe;
  }
  if (!user.activeTenantId) return '/negocios';
  if (safe && safe.split('?')[0].startsWith(`/app/${user.activeTenantId}/`)) return safe;
  return `/app/${encodeURIComponent(user.activeTenantId)}/dashboard`;
}
