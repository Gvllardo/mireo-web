import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { BusinessBrandingService } from './business-branding.service';

describe('Logo del negocio activo', () => {
  it('cancela solicitudes al cambiar de negocio y no revierte una actualización local', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(BusinessBrandingService);
    const requests = TestBed.inject(HttpTestingController);
    service.select('one');
    const old = requests.expectOne(`${environment.apiBaseUrl}/tenants/one/branding`);
    service.select('two');
    expect(old.cancelled).toBe(true);
    const current = requests.expectOne(`${environment.apiBaseUrl}/tenants/two/branding`);
    service.select('two');
    requests.expectNone(`${environment.apiBaseUrl}/tenants/two/branding`);
    service.update('two', '/new-logo');
    expect(current.cancelled).toBe(true);
    expect(service.logoUrl()).toBe('/new-logo');
    service.update('one', '/other-tenant');
    expect(service.logoUrl()).toBe('/new-logo');
    service.select(null);
    expect(service.logoUrl()).toBeNull();
    requests.verify();
  });

  it('informa el error y permite reintentar', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(BusinessBrandingService);
    const requests = TestBed.inject(HttpTestingController);
    service.select('one');
    requests.expectOne(`${environment.apiBaseUrl}/tenants/one/branding`)
      .flush(null, { status: 503, statusText: 'Unavailable' });
    expect(service.error()).toBe(true);
    service.reload();
    requests.expectOne(`${environment.apiBaseUrl}/tenants/one/branding`).flush({ logoUrl: 'https://example.test/legacy' });
    expect(service.error()).toBe(false);
    expect(service.logoUrl()).toBe('https://example.test/legacy');
    requests.verify();
  });
});
