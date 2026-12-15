import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, Membership } from '../../core/auth/auth.service';
import { BusinessConfiguration, BusinessConfigurationService, configurationRequest } from '../../core/businesses/business-configuration.service';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';
import { NotificationService } from '../../core/notifications/notification.service';
import { flushBranding } from '../../testing/branding-testing';

const api = environment.apiBaseUrl;
const url = `${api}/tenants/tenant/configuration`;
const config: BusinessConfiguration = {
  tenantId: 'tenant', name: 'Negocio', slug: 'negocio', category: 'BeautyAndAesthetics',
  createdAt: '2026-01-01', updatedAt: '2026-01-01',
  settings: {
    timeZone: 'America/Santiago', bookingAdvanceLimitDays: 30, pendingExpirationHours: 24,
    cancellationMinimumNoticeHours: 12, allowCustomerCancellation: true,
    allowCustomerRescheduling: false, updatedAt: '2026-01-01',
  },
  publicProfile: {
    displayName: 'Mi negocio', description: 'Descripción', logoUrl: 'https://example.com/logo',
    coverImageUrl: null, contactEmail: 'contacto@example.com', contactPhone: null,
    address: null, isPublished: false, updatedAt: '2026-01-01',
  },
};

describe('Configuración del negocio', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role'] = 'Owner') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withNoXsrfProtection(), withInterceptors([credentialsInterceptor, apiErrorInterceptor, csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    const initialized = firstValueFrom(TestBed.inject(AuthService).initialize());
    requests.expectOne(`${api}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant',
      memberships: [{ tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role, status: 'Active' }],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/tenant/settings');
    harness.detectChanges();
    return harness;
  }

  function click(element: HTMLElement, label: string) {
    const button = [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => (item.querySelector('.label')?.textContent ?? item.textContent)?.trim() === label);
    expect(button, label).toBeTruthy();
    button!.click();
  }

  function input(element: HTMLElement, id: string, value: string) {
    const field = element.querySelector<HTMLInputElement>(`#${id}`)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
  }

  function submit(element: HTMLElement) {
    element.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  const notices = () => TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' ');
  const get = () => requests.expectOne((request) => request.url === url && request.method === 'GET');
  const put = () => requests.expectOne((request) => request.url === url && request.method === 'PUT');

  afterEach(() => { flushBranding(requests); requests.verify(); });

  it.each(['Owner', 'Administrator'] as const)('permite a %s eliminar un logo histórico sin editar los demás datos', async (role) => {
    const harness = await open(role);
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    const editor = element.querySelector<HTMLElement>('app-image-editor')!;
    expect(editor.querySelector('img')?.getAttribute('src')).toBe(config.publicProfile.logoUrl);
    click(editor, 'Eliminar imagen');
    harness.detectChanges();
    click(editor.querySelector<HTMLElement>('app-confirmation-dialog')!, 'Eliminar imagen');
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const deletion = requests.expectOne(`${api}/tenants/tenant/images/logo`);
    expect(deletion.request.method).toBe('DELETE');
    expect(deletion.request.withCredentials).toBe(true);
    expect(deletion.request.headers.get('X-CSRF-TOKEN')).toBe('token');
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(editor.querySelector('img')).toBeNull();
    expect(element.querySelector('app-image-display.workspace-logo img')).toBeNull();
    expect(element.querySelector<HTMLInputElement>('#settings-name')?.value).toBe('Negocio');
  });

  it('no revierte en pantalla una imagen eliminada mientras se guarda la configuración', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    input(element, 'settings-name', 'Nuevo nombre');
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const update = put();
    const editor = element.querySelector<HTMLElement>('app-image-editor')!;
    click(editor, 'Eliminar imagen');
    harness.detectChanges();
    click(editor.querySelector<HTMLElement>('app-confirmation-dialog')!, 'Eliminar imagen');
    requests.expectOne(`${api}/tenants/tenant/images/logo`).flush(null, { status: 204, statusText: 'No Content' });
    update.flush({ ...config, name: 'Nuevo nombre' });
    harness.detectChanges();
    expect(editor.querySelector('img')).toBeNull();
    expect(element.querySelector<HTMLInputElement>('#settings-name')?.value).toBe('Nuevo nombre');
  });

  it('carga, valida el slug y guarda conservando la configuración actual del servidor', async () => {
    const harness = await open();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Cargando configuración');
    get().flush(config);
    harness.detectChanges();
    expect(element.textContent).toContain('Belleza y estética');
    expect(element.textContent).toContain('/reservar/negocio');
    input(element, 'settings-slug', 'invalido--slug');
    submit(element);
    harness.detectChanges();
    expect(element.textContent).toContain('sin espacios ni guiones consecutivos');
    expect(notices()).toContain('Revisa los campos');
    requests.expectNone(url);
    input(element, 'settings-name', 'Nuevo nombre');
    input(element, 'settings-slug', 'nuevo-slug');
    submit(element);
    const latest = { ...config, settings: { ...config.settings, bookingAdvanceLimitDays: 45 } };
    get().flush(latest);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const update = put();
    expect(update.request.headers.get('X-CSRF-TOKEN')).toBe('token');
    expect(update.request.body).toEqual({ ...configurationRequest(latest), name: 'Nuevo nombre', slug: 'nuevo-slug' });
    update.flush({ ...latest, name: 'Nuevo nombre', slug: 'nuevo-slug' });
    harness.detectChanges();
    expect(notices()).toContain('Configuración guardada');
  });

  it('informa conflictos de slug sin afirmar que está disponible', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    input(element, 'settings-slug', 'ocupado');
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    put().flush({ code: 'business_slug_conflict' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(notices()).toContain('ya está en uso');
    expect(element.querySelector<HTMLInputElement>('#settings-slug')?.value).toBe('ocupado');
  });

  it('publica y despublica usando solo los datos guardados y muestra el enlace', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    input(element, 'settings-name', 'Cambio sin guardar');
    click(element, 'Página pública');
    harness.detectChanges();
    expect(element.textContent).toContain('Borrador');
    click(element, 'Publicar página');
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const publish = put();
    expect(publish.request.body).toEqual({ ...configurationRequest(config), isPublished: true });
    const published = { ...config, publicProfile: { ...config.publicProfile, isPublished: true } };
    publish.flush(published);
    harness.detectChanges();
    expect(notices()).toContain('Página publicada');
    expect(element.querySelector<HTMLAnchorElement>('a[href$="/reservar/negocio"]')).toBeTruthy();
    click(element, 'Despublicar página');
    get().flush(published);
    const unpublish = put();
    expect(unpublish.request.body.isPublished).toBe(false);
    unpublish.flush(config);
    harness.detectChanges();
    expect(notices()).toContain('Página despublicada');
    expect(element.querySelector('a[href$="/reservar/negocio"]')).toBeNull();
    click(element, 'General');
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#settings-name')?.value).toBe('Cambio sin guardar');
  });

  it('permite editar contacto y zona horaria con validación', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Contacto');
    harness.detectChanges();
    input(element, 'settings-email', 'invalido');
    submit(element);
    harness.detectChanges();
    expect(element.textContent).toContain('Ingresa un correo válido');
    requests.expectNone(url);
    input(element, 'settings-email', 'nuevo@example.com');
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const contact = put();
    expect(contact.request.body.contactEmail).toBe('nuevo@example.com');
    contact.flush({ ...config, publicProfile: { ...config.publicProfile, contactEmail: 'nuevo@example.com' } });
    harness.detectChanges();
    click(element, 'Horarios y zona horaria');
    harness.detectChanges();
    input(element, 'settings-zone', 'Not_A_Zone');
    submit(element);
    requests.expectNone(url);
    input(element, 'settings-zone', 'America/Bogota');
    submit(element);
    get().flush(config);
    const zone = put();
    expect(zone.request.body.timeZone).toBe('America/Bogota');
    zone.flush({ ...config, settings: { ...config.settings, timeZone: 'America/Bogota' } });
  });

  it('informa la zona horaria rechazada por el servidor sin perder el dato ingresado', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Horarios y zona horaria');
    harness.detectChanges();
    input(element, 'settings-zone', 'America/Inexistente');
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    put().flush({ code: 'time_zone_invalid' }, { status: 400, statusText: 'Bad Request' });
    expect(notices()).toContain('La zona horaria no es válida');
    expect(element.querySelector<HTMLInputElement>('#settings-zone')?.value).toBe('America/Inexistente');
  });

  it('carga y guarda políticas conservando los demás campos actuales y las recarga desde el servidor', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Políticas de reserva');
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#settings-advance')?.value).toBe('30');
    expect(element.querySelector<HTMLInputElement>('#settings-expiration')?.value).toBe('24');
    expect(element.querySelector<HTMLInputElement>('#settings-cancellation-notice')?.value).toBe('12');
    const cancellation = element.querySelector<HTMLInputElement>('input[formControlName="allowCustomerCancellation"]')!;
    const changes = element.querySelector<HTMLInputElement>('input[formControlName="allowCustomerRescheduling"]')!;
    expect(cancellation.checked).toBe(true);
    expect(changes.checked).toBe(false);
    input(element, 'settings-advance', '60');
    input(element, 'settings-expiration', '48');
    input(element, 'settings-cancellation-notice', '0');
    cancellation.click();
    changes.click();
    submit(element);
    harness.detectChanges();
    expect(element.querySelector<HTMLFieldSetElement>('fieldset')?.disabled).toBe(true);
    expect(element.textContent).toContain('Guardando');
    const latest = { ...config, name: 'Cambio reciente', publicProfile: { ...config.publicProfile, logoUrl: 'https://example.com/nuevo' } };
    get().flush(latest);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const update = put();
    const policyValues = {
      bookingAdvanceLimitDays: 60, pendingExpirationHours: 48, cancellationMinimumNoticeHours: 0,
      allowCustomerCancellation: false, allowCustomerRescheduling: true,
    };
    expect(update.request.body).toEqual({ ...configurationRequest(latest), ...policyValues });
    const saved = { ...latest, settings: { ...latest.settings, ...policyValues } };
    update.flush(saved);
    harness.detectChanges();
    expect(notices()).toContain('Configuración guardada');
    await harness.navigateByUrl('/negocios');
    requests.expectOne(`${api}/tenants`).flush([]);
    await harness.navigateByUrl('/app/tenant/settings');
    get().flush(saved);
    harness.detectChanges();
    const reloaded = harness.routeNativeElement as HTMLElement;
    click(reloaded, 'Políticas de reserva');
    harness.detectChanges();
    expect(reloaded.querySelector<HTMLInputElement>('#settings-advance')?.value).toBe('60');
    expect(reloaded.querySelector<HTMLInputElement>('#settings-expiration')?.value).toBe('48');
    expect(reloaded.querySelector<HTMLInputElement>('#settings-cancellation-notice')?.value).toBe('0');
    expect(reloaded.querySelector<HTMLInputElement>('input[formControlName="allowCustomerCancellation"]')?.checked).toBe(false);
    expect(reloaded.querySelector<HTMLInputElement>('input[formControlName="allowCustomerRescheduling"]')?.checked).toBe(true);
  });

  it('valida enteros y límites de las políticas sin enviar solicitudes', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Políticas de reserva');
    harness.detectChanges();
    for (const [id, value] of [
      ['settings-advance', ''], ['settings-advance', '0'], ['settings-advance', '61'],
      ['settings-advance', '1.5'], ['settings-expiration', '0'], ['settings-expiration', '2147483648'],
      ['settings-expiration', '2.5'], ['settings-cancellation-notice', '-1'],
      ['settings-cancellation-notice', '2147483648'], ['settings-cancellation-notice', '0.5'],
    ]) {
      input(element, id, value);
      submit(element);
      harness.detectChanges();
      expect(element.querySelector<HTMLInputElement>(`#${id}`)?.getAttribute('aria-invalid')).toBe('true');
      requests.expectNone(url);
      input(element, id, id === 'settings-cancellation-notice' ? '0' : '1');
    }
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const update = put();
    expect(update.request.body.bookingAdvanceLimitDays).toBe(1);
    expect(update.request.body.pendingExpirationHours).toBe(1);
    expect(update.request.body.cancellationMinimumNoticeHours).toBe(0);
    update.flush(config);
  });

  it('conserva los valores editados cuando el servidor rechaza políticas', async () => {
    const harness = await open();
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Políticas de reserva');
    harness.detectChanges();
    input(element, 'settings-advance', '20');
    submit(element);
    get().flush(config);
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    put().flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(notices()).toContain('resultado podría ser incierto');
    expect(element.querySelector<HTMLInputElement>('#settings-advance')?.value).toBe('20');
    expect(element.querySelector<HTMLFieldSetElement>('fieldset')?.disabled).toBe(false);
  });

  it('Administrator consulta sin opciones de modificación', async () => {
    const harness = await open('Administrator');
    get().flush(config);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Solo la persona propietaria');
    expect(element.querySelector<HTMLFieldSetElement>('fieldset')?.disabled).toBe(true);
    expect(element.querySelector('button[type="submit"]')).toBeNull();
    click(element, 'Página pública');
    harness.detectChanges();
    expect(element.textContent).not.toContain('Publicar página');
    click(element, 'Políticas de reserva');
    harness.detectChanges();
    expect(element.querySelector<HTMLInputElement>('#settings-advance')?.value).toBe('30');
    expect(element.querySelector<HTMLInputElement>('input[formControlName="allowCustomerCancellation"]')?.checked).toBe(true);
    expect(element.querySelector<HTMLFieldSetElement>('fieldset')?.disabled).toBe(true);
    expect(element.querySelector('button[type="submit"]')).toBeNull();
    submit(element);
    requests.expectNone(url);
  });

  it('Professional no ve el enlace ni consulta configuración aunque entre por URL', async () => {
    const harness = await open('Professional');
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('nav a[href="/app/tenant/settings"]')).toBeNull();
    expect(element.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone(url);
  });

  it('muestra errores de carga y permite reintentar', async () => {
    const harness = await open();
    get().flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar');
    click(element, 'Intentar de nuevo');
    get().flush(config);
    harness.detectChanges();
    expect(element.textContent).toContain('Información general');
  });

  it('el servicio usa el id codificado y envía el contrato completo', async () => {
    await open('Professional');
    const service = TestBed.inject(BusinessConfigurationService);
    const result = firstValueFrom(service.update('id/otro', configurationRequest(config)));
    requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' });
    const request = requests.expectOne(`${api}/tenants/id%2Fotro/configuration`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(configurationRequest(config));
    request.flush(config);
    await expect(result).resolves.toEqual(config);
  });
});
