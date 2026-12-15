import { HttpTestingController } from '@angular/common/http/testing';

export function flushBranding(requests: HttpTestingController): void {
  for (const request of requests.match((req) => req.method === 'GET' && /\/tenants\/[^/]+\/branding$/.test(req.url))) {
    if (!request.cancelled) request.flush({ logoUrl: null });
  }
}
