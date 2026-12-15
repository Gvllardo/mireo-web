import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { AuthService, Membership } from '../../core/auth/auth.service';
import { apiErrorInterceptor, credentialsInterceptor, csrfInterceptor } from '../../core/http/api.interceptors';
import { NotificationService } from '../../core/notifications/notification.service';

const api = environment.apiBaseUrl;
const base = `${api}/tenants/tenant`;
const page = <T>(items: T[], totalCount = items.length, pageNumber = 1) =>
  ({ items, page: pageNumber, pageSize: 100, totalCount });
const person = {
  id: 'one', membershipId: 'member', displayName: 'Ana', description: 'Especialista',
  isActive: true, membershipStatus: 'Active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};
const service = {
  id: 'service', name: 'Corte', description: null, durationMinutes: 30, price: 1000, currency: 'CLP',
  bufferBeforeMinutes: 0, bufferAfterMinutes: 0, isActive: true, createdAt: '', updatedAt: '',
};
const association = {
  staffServiceId: 'association', serviceId: 'service', serviceName: 'Corte',
  durationMinutes: 30, price: 1000, currency: 'CLP', serviceIsActive: true, associationIsActive: true,
};
const exception = {
  id: 'exception', staffMemberId: 'one', type: 'Block', startAt: '2026-12-15T12:30:45.123Z',
  endAt: '2026-12-15T13:30:45.123Z', reason: 'Descanso', createdAt: '2026-12-01T00:00:00Z',
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Gestión de profesionales', () => {
  let requests: HttpTestingController;

  async function open(role: Membership['role'] = 'Owner', path = '/app/tenant/professionals',
    extraMemberships: Membership[] = []) {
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
      memberships: [{ tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role, status: 'Active' },
        ...extraMemberships],
    });
    await initialized;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
    harness.detectChanges();
    return harness;
  }
  function get(url: string) { return requests.expectOne((req) => req.url === url && req.method === 'GET'); }
  function csrf() { requests.expectOne(`${api}/auth/csrf`).flush({ requestToken: 'token' }); }
  function notices() { return TestBed.inject(NotificationService).notifications().map((item) => item.message).join(' '); }
  function click(element: HTMLElement, label: string) {
    const button = [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
    expect(button, label).toBeTruthy();
    button!.click();
  }
  function input(element: HTMLElement, selector: string, value: string) {
    const control = element.querySelector<HTMLInputElement>(selector)!;
    expect(control, selector).toBeTruthy();
    control.value = value;
    control.dispatchEvent(new Event('input'));
    control.dispatchEvent(new Event('change'));
  }
  function initial(items = [person]) {
    get(`${base}/professionals`).flush(page(items));
    get(`${base}/invitations`).flush([]);
    for (const item of items) get(`${base}/professionals/${item.id}/services`).flush([]);
  }
  async function detail(harness: RouterTestingHarness, blocks: object[] = [], section = 'Disponibilidad') {
    const link = (harness.routeNativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.manage-link')!;
    expect(link).toBeTruthy();
    link.click();
    await harness.fixture.whenStable();
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/services`).flush([]);
    get(`${base}/services`).flush(page([service]));
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'America/Santiago', blocks });
    harness.detectChanges();
    click(harness.routeNativeElement as HTMLElement, section);
    harness.detectChanges();
  }
  async function exceptionsPage(harness: RouterTestingHarness, items: object[] = []) {
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('#exceptions-title')).toBeNull();
    element.querySelector<HTMLAnchorElement>('.availability-nav a')!.click();
    await harness.fixture.whenStable();
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/availability/exceptions`).flush(page(items));
    harness.detectChanges();
  }
  afterEach(() => requests.verify());

  it('carga todas las páginas, servicios y búsqueda; informa fallos por profesional', async () => {
    const harness = await open();
    expect(harness.routeNativeElement?.textContent).toContain('Cargando profesionales');
    get(`${base}/invitations`).flush([]);
    get(`${base}/professionals`).flush(page([person], 101));
    get(`${base}/professionals`).flush(page([{ ...person, id: 'two', displayName: 'Bea', isActive: false }], 101, 2));
    get(`${base}/professionals/one/services`).flush([association]);
    get(`${base}/professionals/two/services`).flush(null, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Especialista');
    expect(element.textContent).toContain('Corte');
    expect(element.textContent).toContain('Inactivo');
    expect(element.textContent).toContain('No pudimos cargar los servicios');
    input(element, 'input[type=search]', 'BEA');
    harness.detectChanges();
    expect(element.querySelectorAll('.card').length).toBe(1);
    expect(element.querySelector('.card')?.textContent).toContain('Bea');
    input(element, 'input[type=search]', 'nadie');
    harness.detectChanges();
    expect(element.textContent).toContain('No encontramos profesionales');
  });

  it('muestra errores, reintenta y presenta listado vacío', async () => {
    const harness = await open();
    get(`${base}/professionals`).flush(null, { status: 503, statusText: 'Unavailable' });
    get(`${base}/invitations`).flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar los profesionales');
    click(element, 'Intentar de nuevo');
    get(`${base}/professionals`).flush(page([]));
    click(element, 'Reintentar invitaciones');
    get(`${base}/invitations`).flush([]);
    harness.detectChanges();
    expect(element.textContent).toContain('Todavía no hay profesionales');
    expect(element.textContent).toContain('Aún no hay invitaciones');
  });

  it('valida invitaciones, informa conflictos y muestra pendientes y aceptadas', async () => {
    const harness = await open('Administrator');
    initial([]);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Invitar profesional');
    harness.detectChanges();
    expect(element.textContent).toContain('Ingresa un correo electrónico válido');
    input(element, '#invitation-email', 'ana@example.com');
    click(element, 'Invitar profesional');
    csrf();
    const request = requests.expectOne(`${base}/invitations`);
    expect(request.request.body).toEqual({ email: 'ana@example.com', role: 'Professional' });
    request.flush({ code: 'invitation_already_pending' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(notices()).toContain('Ya existe una invitación pendiente');
    click(element, 'Invitar profesional');
    requests.expectOne(`${base}/invitations`).flush({ id: 'invitation' });
    get(`${base}/invitations`).flush([
      { id: 'a', email: 'a@example.com', status: 'Pending', expiresAt: '2099-01-01T00:00:00Z' },
      { id: 'b', email: 'b@example.com', status: 'Accepted', expiresAt: '2026-01-01T00:00:00Z' },
    ]);
    harness.detectChanges();
    expect(element.textContent).toContain('Pendiente');
    expect(element.textContent).toContain('Aceptada');
    expect(notices()).toContain('puesto en cola');
  });

  it('no consulta ni permite administrar equipos a profesionales', async () => {
    const harness = await open('Professional');
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    expect(harness.routeNativeElement?.querySelector('#members-title')).toBeNull();
    expect(harness.routeNativeElement?.textContent).not.toContain('Miembros');
    requests.expectNone(`${base}/invitations`);
    requests.expectNone(`${base}/memberships`);
    requests.expectNone((req) => req.url === `${base}/professionals`);
  });

  it.each(['Owner', 'Administrator'] as const)('muestra roles y estados de memberships para %s', async (role) => {
    const harness = await open(role);
    initial([{ ...person, isActive: false }]);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('.card .status')?.textContent).toContain('Inactivo');
    click(element, 'Miembros');
    harness.detectChanges();
    expect(element.textContent).toContain('Cargando miembros');
    const request = get(`${base}/memberships`);
    request.flush([
      { id: 'owner', userId: 'u1', email: 'owner@example.com', role: 'Owner', status: 'Active', staffMemberId: null },
      { id: 'admin', userId: 'u2', email: 'admin@example.com', role: 'Administrator', status: 'Inactive', staffMemberId: null },
      { id: 'member', userId: 'u3', email: 'pro@example.com', role: 'Professional', status: 'Active', staffMemberId: 'one' },
    ]);
    harness.detectChanges();
    const rows = [...element.querySelectorAll('#members-title ~ .rows li')];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('owner@example.com');
    expect(rows[0].textContent).toContain('Propietario');
    expect(rows[0].textContent).toContain('Membresía activa');
    expect(rows[1].textContent).toContain('admin@example.com');
    expect(rows[1].textContent).toContain('Administrador');
    expect(rows[1].textContent).toContain('Membresía inactiva');
    expect(rows[2].textContent).toContain('pro@example.com');
    expect(rows[2].textContent).toContain('Profesional');
    expect(rows[2].textContent).toContain('Membresía activa');
    click(element, 'Profesionales e invitaciones');
    harness.detectChanges();
    expect(element.textContent).toContain('Invitaciones');
    expect(element.querySelector('.card .status')?.textContent).toContain('Inactivo');
  });

  it('informa errores del listado de miembros y permite reintentar con respuesta vacía', async () => {
    const harness = await open();
    initial([]);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Miembros');
    get(`${base}/memberships`).flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(element.textContent).toContain('No pudimos cargar los miembros');
    expect(element.textContent).toContain('No pudimos conectar');
    click(element, 'Reintentar miembros');
    harness.detectChanges();
    expect(element.textContent).toContain('Cargando miembros');
    get(`${base}/memberships`).flush([]);
    harness.detectChanges();
    expect(element.textContent).toContain('Aún no hay miembros');
  });

  it.each(['cargados', 'pendientes'])('descarta miembros %s al cambiar de negocio', async (state) => {
    const other: Membership = {
      tenantId: 'tenant-2', tenantName: 'Otro negocio', tenantSlug: 'otro', category: null,
      role: 'Administrator', status: 'Active',
    };
    const harness = await open('Owner', '/app/tenant/professionals', [other]);
    initial([]);
    harness.detectChanges();
    let element = harness.routeNativeElement as HTMLElement;
    click(element, 'Miembros');
    get(`${base}/memberships`).flush([
      { id: 'a', userId: 'a', email: 'anterior@example.com', role: 'Owner', status: 'Active', staffMemberId: null },
    ]);
    harness.detectChanges();
    expect(element.textContent).toContain('anterior@example.com');
    const previous = state === 'pendientes' ? (() => {
      click(element, 'Miembros');
      return get(`${base}/memberships`);
    })() : null;

    const navigation = harness.navigateByUrl('/app/tenant-2/professionals');
    await tick();
    csrf();
    requests.expectOne(`${api}/tenants/tenant-2/select`).flush(null);
    await tick();
    requests.expectOne(`${api}/auth/me`).flush({
      id: 'user', email: 'user@example.com', emailConfirmed: true, activeTenantId: 'tenant-2',
      memberships: [
        { tenantId: 'tenant', tenantName: 'Negocio', tenantSlug: 'negocio', category: null, role: 'Owner', status: 'Active' },
        other,
      ],
    });
    await navigation;
    if (previous) expect(previous.cancelled).toBe(true);
    get(`${api}/tenants/tenant-2/professionals`).flush(page([]));
    get(`${api}/tenants/tenant-2/invitations`).flush([]);
    harness.detectChanges();
    element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).not.toContain('anterior@example.com');
    get(`${api}/tenants/tenant-2/memberships`).flush([
      { id: 'b', userId: 'b', email: 'nuevo@example.com', role: 'Administrator', status: 'Active', staffMemberId: null },
    ]);
    harness.detectChanges();
    expect(element.textContent).toContain('nuevo@example.com');
    expect(element.textContent).not.toContain('anterior@example.com');
  });

  it.each(['one', 'otro'])('no consulta disponibilidad al abrir el perfil %s como Professional', async (id) => {
    const harness = await open('Professional', `/app/tenant/professionals/${id}?section=availability`);
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals/`));
  });

  it('carga el perfil propio desde la sesión y guarda y vuelve a consultar la semana', async () => {
    const harness = await open('Professional', '/app/tenant/availability/me?staffMemberId=otro');
    expect(harness.routeNativeElement?.textContent).toContain('Cargando profesional');
    get(`${base}/professionals/me`).flush(person);
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No hay bloques de atención');
    expect(element.querySelector('.detail-nav')).toBeNull();
    requests.expectNone(`${base}/professionals/one/services`);
    click(element, 'Añadir bloque');
    harness.detectChanges();
    const times = element.querySelectorAll<HTMLInputElement>('.block input[type=time]');
    times[0].value = '09:00'; times[0].dispatchEvent(new Event('input'));
    times[1].value = '12:00'; times[1].dispatchEvent(new Event('input'));
    click(element, 'Guardar semana');
    csrf();
    const denied = requests.expectOne(`${base}/professionals/one/availability/weekly`);
    denied.flush(null, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();
    expect(notices()).toContain('No tienes permisos');
    click(element, 'Guardar semana');
    const save = requests.expectOne(`${base}/professionals/one/availability/weekly`);
    expect(save.request.body.blocks).toEqual([{ dayOfWeek: 'Monday', startTime: '09:00', endTime: '12:00' }]);
    save.flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    get(`${base}/professionals/one/availability/weekly`).flush({
      staffMemberId: 'one', timeZone: 'UTC',
      blocks: [{ id: 'block', dayOfWeek: 'Monday', startTime: '09:00:00', endTime: '12:00:00' }],
    });
    harness.detectChanges();
    expect(element.querySelectorAll('.block').length).toBe(1);
    expect(notices()).toContain('Disponibilidad semanal guardada');
    expect(element.querySelector<HTMLAnchorElement>('.availability-nav a')?.getAttribute('href'))
      .toBe('/app/tenant/availability/me/exceptions');
  });

  it('informa si no existe el perfil propio y permite reintentar', async () => {
    const harness = await open('Professional', '/app/tenant/availability/me');
    get(`${base}/professionals/me`).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No encontramos tu perfil profesional');
    requests.expectNone((req) => req.url.includes('/availability/weekly'));
    click(element, 'Intentar de nuevo');
    get(`${base}/professionals/me`).flush(null, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();
    expect(element.textContent).toContain('No tienes permisos');
  });

  it('muestra la semana en modo de consulta si el perfil propio está inactivo', async () => {
    const harness = await open('Professional', '/app/tenant/availability/me');
    get(`${base}/professionals/me`).flush({ ...person, isActive: false });
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC',
      blocks: [{ id: 'block', dayOfWeek: 'Monday', startTime: '09:00:00', endTime: '12:00:00' }] });
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector<HTMLSelectElement>('.block select')?.disabled).toBe(true);
    expect(element.querySelector<HTMLInputElement>('.block input')?.disabled).toBe(true);
    expect([...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Guardar semana')?.disabled).toBe(true);
  });

  it('bloquea la pantalla propia para administradores sin consultar el perfil', async () => {
    const harness = await open('Owner', '/app/tenant/availability/me');
    expect(harness.routeNativeElement?.textContent).toContain('disponible para profesionales');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals`));
  });

  it('gestiona excepciones propias y muestra las reservas afectadas', async () => {
    const harness = await open('Professional', '/app/tenant/availability/me/exceptions');
    get(`${base}/professionals/me`).flush(person);
    get(`${base}/professionals/one/availability/exceptions`).flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Nueva excepción');
    harness.detectChanges();
    await harness.fixture.whenStable();
    input(element, '[name=start]', '2026-12-15T12:30');
    input(element, '[name=end]', '2026-12-15T13:30');
    click(element, 'Guardar excepción');
    csrf();
    const create = requests.expectOne(`${base}/professionals/one/availability/exceptions`);
    expect(create.request.body.type).toBe('Block');
    create.flush({ exception, potentiallyAffectedBookingCount: 1, potentiallyAffectedBookings: [
      { bookingId: 'booking', startAt: '2026-12-15T12:30:00Z', endAt: '2026-12-15T13:00:00Z' },
    ] });
    get(`${base}/professionals/one/availability/exceptions`).flush(page([exception]));
    harness.detectChanges();
    expect(element.textContent).toContain('Reservas potencialmente afectadas: 1');
    expect(element.textContent).toContain('15/12/2026 12:30');
    click(element, 'Editar');
    harness.detectChanges();
    await harness.fixture.whenStable();
    input(element, '[name=type]', 'AdditionalAvailability');
    click(element, 'Guardar excepción');
    const update = requests.expectOne(`${base}/professionals/one/availability/exceptions/exception`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body.type).toBe('AdditionalAvailability');
    const additional = { ...exception, type: 'AdditionalAvailability' };
    update.flush({ exception: additional, potentiallyAffectedBookingCount: 0, potentiallyAffectedBookings: [] });
    get(`${base}/professionals/one/availability/exceptions`).flush(page([additional]));
    harness.detectChanges();
    expect(element.textContent).toContain('Disponibilidad adicional');
    click(element, 'Eliminar');
    harness.detectChanges();
    click(element, 'Confirmar eliminación');
    const remove = requests.expectOne(`${base}/professionals/one/availability/exceptions/exception`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
    get(`${base}/professionals/one/availability/exceptions`).flush(page([]));
    harness.detectChanges();
    expect(element.textContent).toContain('No hay excepciones');
  });

  it('permite consultar y guardar horarios propios por fecha', async () => {
    const harness = await open('Professional', '/app/tenant/availability/me/dates');
    get(`${base}/professionals/me`).flush(person);
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    get(`${base}/professionals/one/availability/overrides`).flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Guardar fecha');
    csrf();
    const request = requests.expectOne(`${base}/professionals/one/availability/overrides`);
    const date = request.request.body.localDate;
    request.flush({ override: { id: 'closed', staffMemberId: 'one', localDate: date, timeZone: 'UTC',
      blocks: [], timeWarnings: [], createdAt: '' }, created: true,
      potentiallyAffectedBookingCount: 0, potentiallyAffectedBookings: [] });
    harness.detectChanges();
    expect(element.textContent).toContain('horario base cerrado');
    expect(element.querySelector<HTMLAnchorElement>('.back-link')?.getAttribute('href'))
      .toBe('/app/tenant/availability/me');
  });

  it('confirma el reenvío, evita duplicados, muestra errores y actualiza la expiración', async () => {
    const harness = await open();
    get(`${base}/professionals`).flush(page([]));
    const pending = { id: 'a', email: 'a@example.com', status: 'Pending', expiresAt: '2099-01-01T00:00:00Z' };
    get(`${base}/invitations`).flush([
      pending,
      { ...pending, id: 'b', status: 'Accepted' },
      { ...pending, id: 'c', status: 'Revoked' },
      { ...pending, id: 'd', status: 'Expired' },
      { ...pending, id: 'e', expiresAt: '2020-01-01T00:00:00Z' },
    ]);
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect([...element.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Reenviar invitación').length).toBe(1);
    click(element, 'Reenviar invitación');
    harness.detectChanges();
    expect(element.textContent).toContain('El enlace anterior dejará de funcionar');
    const actions = element.querySelector<HTMLElement>('.rows .actions')!;
    expect(actions).toBeTruthy();
    expect(actions.querySelector('.button')?.textContent).toContain('Confirmar reenvío');
    expect(actions.querySelector('.secondary')?.textContent).toContain('Cancelar');
    expect(getComputedStyle(actions).gap).toBe('0.8rem');
    expect(getComputedStyle(actions).flexWrap).toBe('wrap');
    requests.expectNone(`${base}/invitations/a/resend`);
    click(element, 'Cancelar');
    harness.detectChanges();
    click(element, 'Reenviar invitación');
    harness.detectChanges();
    click(element, 'Confirmar reenvío');
    csrf();
    const request = requests.expectOne(`${base}/invitations/a/resend`);
    harness.detectChanges();
    expect(element.textContent).toContain('Reenviando');
    expect([...element.querySelectorAll('button')].find((b) => b.textContent?.includes('Reenviando'))?.disabled).toBe(true);
    request.flush(null, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    expect(notices()).toContain('No pudimos conectar');
    click(element, 'Confirmar reenvío');
    requests.expectOne(`${base}/invitations/a/resend`).flush({ ...pending, expiresAt: '2099-02-02T12:00:00Z' });
    harness.detectChanges();
    expect(element.textContent).toContain('02/02/2099');
    expect(notices()).toContain('Invitación reenviada');
  });

  it('navega desde el listado y conserva la búsqueda al volver', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    const list = harness.routeNativeElement as HTMLElement;
    expect(list.querySelector('#weekly-title')).toBeNull();
    input(list, 'input[type=search]', 'Ana');
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals?q=Ana');
    const link = list.querySelector<HTMLAnchorElement>('.manage-link')!;
    expect(link.getAttribute('href')).toBe('/app/tenant/professionals/one?q=Ana');
    await detail(harness, [], 'General');
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals/one?q=Ana');
    let element = harness.routeNativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('Ana');
    expect(element.querySelector('#general-title')?.parentElement?.hasAttribute('hidden')).toBe(false);
    expect(element.querySelector('#assigned-title')?.parentElement?.hasAttribute('hidden')).toBe(true);
    element.querySelector<HTMLAnchorElement>('.back-link')!.click();
    await harness.fixture.whenStable();
    initial();
    harness.detectChanges();
    element = harness.routeNativeElement as HTMLElement;
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals?q=Ana');
    expect(element.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('Ana');
    expect(element.querySelector('#weekly-title')).toBeNull();
  });

  it('permite acceso directo al profesional del negocio', async () => {
    const harness = await open('Administrator', '/app/tenant/professionals/one');
    expect(harness.routeNativeElement?.textContent).toContain('Cargando profesional');
    requests.expectNone((req) => req.url === `${base}/professionals`);
    requests.expectNone(`${base}/invitations`);
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/services`).flush([]);
    get(`${base}/services`).flush(page([]));
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Ana');
    expect(harness.routeNativeElement?.textContent).toContain('Especialista');
  });

  it('no carga datos ni acciones si el profesional no pertenece al negocio', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/otro');
    get(`${base}/professionals/otro`).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('no está disponible en este negocio');
    expect(element.querySelector('.detail-nav')).toBeNull();
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals/otro/`));
    requests.expectNone((req) => req.url === `${base}/services`);
  });

  it('impide acceso directo de Professional sin consultar la API de gestión', async () => {
    const harness = await open('Professional', '/app/tenant/professionals/one');
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals`));
  });

  it('descarta la carga anterior al cambiar de profesional en la misma ruta', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one');
    const previous = get(`${base}/professionals/one`);
    await harness.navigateByUrl('/app/tenant/professionals/two');
    expect(previous.cancelled).toBe(true);
    get(`${base}/professionals/two`).flush({ ...person, id: 'two', displayName: 'Bea' });
    get(`${base}/professionals/two/services`).flush([]);
    get(`${base}/services`).flush(page([]));
    get(`${base}/professionals/two/availability/weekly`).flush({ staffMemberId: 'two', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Bea');
  });

  it('asocia y desasocia servicios con actualización desde API', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    await detail(harness, [], 'Servicios');
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Asociar');
    csrf();
    const add = requests.expectOne(`${base}/professionals/one/services/service`);
    expect(add.request.method).toBe('PUT');
    add.flush(null, { status: 204, statusText: 'No Content' });
    get(`${base}/professionals/one/services`).flush([association]);
    harness.detectChanges();
    click(element, 'Desasociar');
    const remove = requests.expectOne(`${base}/professionals/one/services/service`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
    get(`${base}/professionals/one/services`).flush([{ ...association, associationIsActive: false }]);
    harness.detectChanges();
    expect(notices()).toContain('Servicio desasociado');
    expect(element.textContent).toContain('No asociado');
  });

  it('valida solapamientos y guarda bloques semanales sin alterar los descansos', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    await detail(harness, [
      { id: 'a', dayOfWeek: 'Monday', startTime: '09:00:00', endTime: '12:00:00' },
      { id: 'b', dayOfWeek: 'Monday', startTime: '11:00:00', endTime: '17:00:00' },
    ]);
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Guardar semana');
    harness.detectChanges();
    expect(element.textContent).toContain('no solaparse');
    const times = element.querySelectorAll<HTMLInputElement>('.block input[type=time]');
    times[2].value = '13:00';
    times[2].dispatchEvent(new Event('input'));
    click(element, 'General');
    harness.detectChanges();
    click(element, 'Disponibilidad');
    harness.detectChanges();
    expect(element.querySelectorAll<HTMLInputElement>('.block input[type=time]')[2].value).toBe('13:00');
    click(element, 'Guardar semana');
    harness.detectChanges();
    expect(element.querySelector<HTMLButtonElement>('.detail-nav button')?.disabled).toBe(true);
    expect(element.textContent).toContain('Guardando…');
    csrf();
    const request = requests.expectOne(`${base}/professionals/one/availability/weekly`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.blocks).toEqual([
      { dayOfWeek: 'Monday', startTime: '09:00:00', endTime: '12:00:00' },
      { dayOfWeek: 'Monday', startTime: '13:00', endTime: '17:00:00' },
    ]);
    request.flush({ staffMemberId: 'one', timeZone: 'America/Santiago', blocks: [] });
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'America/Santiago', blocks: [] });
    harness.detectChanges();
    expect(notices()).toContain('Disponibilidad semanal guardada');
  });

  it('navega entre horario y excepciones conservando búsqueda y notificaciones', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one?section=availability&q=Ana');
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/services`).flush([]);
    get(`${base}/services`).flush(page([]));
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    TestBed.inject(NotificationService).show('success', 'Semana guardada', 0);
    await exceptionsPage(harness);
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals/one/availability/exceptions?q=Ana');
    expect(harness.routeNativeElement?.querySelector('#weekly-title')).toBeNull();
    expect(notices()).toContain('Semana guardada');
    (harness.routeNativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.availability-nav a')!.click();
    await harness.fixture.whenStable();
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/services`).flush([]);
    get(`${base}/services`).flush(page([]));
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/app/tenant/professionals/one?section=availability&q=Ana');
    expect(harness.routeNativeElement?.querySelector('#weekly-title')?.closest('[hidden]')).toBeNull();
    expect(notices()).toContain('Semana guardada');
  });

  it('protege el acceso directo a excepciones de otros negocios y de profesionales', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/otro/availability/exceptions');
    get(`${base}/professionals/otro`).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('no está disponible en este negocio');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals/otro/`));
  });

  it('no consulta excepciones al acceder directamente como Professional', async () => {
    const harness = await open('Professional', '/app/tenant/professionals/one/availability/exceptions');
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals`));
  });

  it('valida, crea y elimina excepciones e informa reservas potencialmente afectadas', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    await detail(harness);
    await exceptionsPage(harness);
    await harness.fixture.whenStable();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Nueva excepción');
    harness.detectChanges();
    await harness.fixture.whenStable();
    click(element, 'Guardar excepción');
    harness.detectChanges();
    expect(element.textContent).toContain('Ingresa fechas y horas UTC válidas');
    input(element, '[name=start]', '2026-12-15T12:30');
    input(element, '[name=end]', '2026-12-15T13:30');
    input(element, '[name=reason]', 'Descanso');
    click(element, 'Guardar excepción');
    harness.detectChanges();
    expect(element.textContent).not.toContain('Ingresa fechas y horas UTC válidas');
    csrf();
    const create = requests.expectOne(`${base}/professionals/one/availability/exceptions`);
    expect(create.request.body).toEqual({ type: 'Block', startAt: '2026-12-15T12:30:00.000Z', endAt: '2026-12-15T13:30:00.000Z', reason: 'Descanso' });
    create.flush({ exception, potentiallyAffectedBookingCount: 2, potentiallyAffectedBookings: [] });
    get(`${base}/professionals/one/availability/exceptions`).flush(page([exception]));
    harness.detectChanges();
    expect(notices()).toContain('Reservas potencialmente afectadas: 2');
    click(element, 'Eliminar');
    harness.detectChanges();
    click(element, 'Confirmar eliminación');
    const remove = requests.expectOne(`${base}/professionals/one/availability/exceptions/exception`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
    get(`${base}/professionals/one/availability/exceptions`).flush(page([]));
    harness.detectChanges();
    expect(notices()).toContain('No se modificó ninguna reserva');
  });

  it('edita excepciones sin perder segundos y permite disponibilidad adicional', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one/availability/exceptions');
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/availability/exceptions`).flush({ items: [exception], totalCount: 2, page: 1, pageSize: 1 });
    get(`${base}/professionals/one/availability/exceptions`).flush({ items: [{ ...exception, id: 'other' }], totalCount: 2, page: 2, pageSize: 1 });
    harness.detectChanges();
    await harness.fixture.whenStable();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Editar');
    harness.detectChanges();
    await harness.fixture.whenStable();
    const type = element.querySelector<HTMLSelectElement>('[name=type]')!;
    type.value = 'AdditionalAvailability';
    type.dispatchEvent(new Event('change'));
    click(element, 'Guardar excepción');
    csrf();
    const update = requests.expectOne(`${base}/professionals/one/availability/exceptions/exception`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({
      type: 'AdditionalAvailability', startAt: exception.startAt, endAt: exception.endAt, reason: 'Descanso',
    });
    update.flush({ detail: 'No se pudo guardar.' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(notices()).toContain('No se pudo guardar.');
    expect(element.textContent).toContain('Editar excepción');
  });

  it('no consulta excepciones con un rango mayor al permitido', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    await detail(harness);
    await exceptionsPage(harness);
    await harness.fixture.whenStable();
    const element = harness.routeNativeElement as HTMLElement;
    const dates = element.querySelectorAll<HTMLInputElement>('input[type=date]');
    dates[0].value = '2024-01-01';
    dates[0].dispatchEvent(new Event('input'));
    dates[1].value = '2026-01-01';
    dates[1].dispatchEvent(new Event('input'));
    click(element, 'Consultar');
    harness.detectChanges();
    expect(element.textContent).toContain('hasta 366 días');
    requests.expectNone((req) => req.url === `${base}/professionals/one/availability/exceptions`);
  });

  it('informa errores al cargar disponibilidad y al cambiar asociaciones', async () => {
    const harness = await open();
    initial();
    harness.detectChanges();
    const link = (harness.routeNativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.manage-link')!;
    link.click();
    await harness.fixture.whenStable();
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/services`).flush([]);
    get(`${base}/services`).flush(page([service]));
    get(`${base}/professionals/one/availability/weekly`).flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    click(harness.routeNativeElement as HTMLElement, 'Disponibilidad');
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos cargar la disponibilidad');
    click(element, 'Reintentar disponibilidad');
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    harness.detectChanges();
    click(element, 'Servicios');
    harness.detectChanges();
    click(element, 'Asociar');
    csrf();
    requests.expectOne(`${base}/professionals/one/services/service`).flush(null, { status: 403, statusText: 'Forbidden' });
    get(`${base}/professionals/one/services`).flush([]);
    harness.detectChanges();
    expect(notices()).toContain('No tienes permisos');
    expect(element.textContent).toContain('No asociado');
  });

  it('muestra la entrada de disponibilidad y enlaza al horario de cada profesional', async () => {
    const harness = await open('Owner', '/app/tenant/availability');
    get(`${base}/professionals`).flush(page([person, { ...person, id: 'two', isActive: false }]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('Inactivo · Solo consulta');
    expect(element.querySelector<HTMLAnchorElement>('.manage-link')?.getAttribute('href'))
      .toBe('/app/tenant/professionals/one?section=availability');
  });

  it('no consulta profesionales desde disponibilidad para un rol no administrador', async () => {
    const harness = await open('Professional', '/app/tenant/availability');
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone((req) => req.url === `${base}/professionals`);
  });

  it('gestiona un horario por fecha, muestra reservas afectadas y permite restaurar la semana', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one/availability/dates');
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    const initialRequest = get(`${base}/professionals/one/availability/overrides`);
    expect(initialRequest.request.params.get('fromDate')).toBe(initialRequest.request.params.get('toDate'));
    initialRequest.flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('se aplica el horario semanal');
    input(element, 'input[type=date]', '2026-12-15');
    const dateRequest = get(`${base}/professionals/one/availability/overrides`);
    expect(dateRequest.request.params.get('fromDate')).toBe('2026-12-15');
    dateRequest.flush(page([]));
    harness.detectChanges();
    click(element, 'Añadir bloque');
    harness.detectChanges();
    input(element, '.block input[type=time]:first-of-type', '09:00');
    const times = element.querySelectorAll<HTMLInputElement>('.block input[type=time]');
    times[1].value = '08:00';
    times[1].dispatchEvent(new Event('input'));
    click(element, 'Guardar fecha');
    harness.detectChanges();
    expect(element.textContent).toContain('no solaparse');
    times[1].value = '17:00';
    times[1].dispatchEvent(new Event('input'));
    click(element, 'Guardar fecha');
    csrf();
    const save = requests.expectOne(`${base}/professionals/one/availability/overrides`);
    harness.detectChanges();
    expect(element.querySelectorAll('.availability-nav a').length).toBe(0);
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual({ localDate: '2026-12-15', blocks: [{ startTime: '09:00', endTime: '17:00' }] });
    const savedOverride = { id: 'date', staffMemberId: 'one', localDate: '2026-12-15', timeZone: 'UTC',
      blocks: [{ id: 'block', startTime: '09:00:00', endTime: '17:00:00' }], timeWarnings: ['hora ambigua'], createdAt: '' };
    save.flush({ override: savedOverride, created: true, potentiallyAffectedBookingCount: 2,
      potentiallyAffectedBookings: [{ bookingId: 'booking', startAt: '2026-12-15T12:00:00Z', endAt: '2026-12-15T13:00:00Z' }] });
    harness.detectChanges();
    expect(element.textContent).toContain('Reservas potencialmente afectadas: 2');
    expect(element.textContent).toContain('Se muestran solo las primeras 1 reservas');
    expect(element.textContent).toContain('hora ambigua');
    click(element, 'Volver al horario semanal');
    harness.detectChanges();
    requests.expectNone(`${base}/professionals/one/availability/overrides/date`);
    click(element, 'Confirmar eliminación');
    const remove = requests.expectOne(`${base}/professionals/one/availability/overrides/date`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(element.textContent).toContain('se aplica el horario semanal');
  });

  it('guarda el cierre de un día y comunica errores de zona horaria', async () => {
    const harness = await open('Administrator', '/app/tenant/professionals/one/availability/dates');
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    get(`${base}/professionals/one/availability/overrides`).flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    click(element, 'Guardar fecha');
    csrf();
    const save = requests.expectOne(`${base}/professionals/one/availability/overrides`);
    expect(save.request.body.blocks).toEqual([]);
    save.flush({ code: 'availability_time_does_not_exist' }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();
    expect(element.textContent).toContain('Una hora no existe');
    click(element, 'Guardar fecha');
    const date = (element.querySelector('input[type=date]') as HTMLInputElement).value;
    requests.expectOne(`${base}/professionals/one/availability/overrides`).flush({
      override: { id: 'closed', staffMemberId: 'one', localDate: date, timeZone: 'UTC', blocks: [], timeWarnings: [], createdAt: '' },
      created: true, potentiallyAffectedBookingCount: 0, potentiallyAffectedBookings: [],
    });
    harness.detectChanges();
    expect(element.textContent).toContain('horario base cerrado');
  });

  it('bloquea cambios por fecha para profesionales inactivos y no consulta sin permiso', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one/availability/dates');
    get(`${base}/professionals/one`).flush({ ...person, isActive: false });
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    get(`${base}/professionals/one/availability/overrides`).flush(page([]));
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect([...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Guardar fecha')?.disabled).toBe(true);
    expect(element.textContent).toContain('no se puede modificar');
  });

  it('permite reintentar la fecha y cancela consultas anteriores al seleccionar otra', async () => {
    const harness = await open('Owner', '/app/tenant/professionals/one/availability/dates');
    get(`${base}/professionals/one`).flush(person);
    get(`${base}/professionals/one/availability/weekly`).flush({ staffMemberId: 'one', timeZone: 'UTC', blocks: [] });
    get(`${base}/professionals/one/availability/overrides`).flush(null, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const element = harness.routeNativeElement as HTMLElement;
    expect(element.textContent).toContain('No pudimos consultar la fecha');
    click(element, 'Reintentar fecha');
    const previous = get(`${base}/professionals/one/availability/overrides`);
    input(element, 'input[type=date]', '2026-12-25');
    expect(previous.cancelled).toBe(true);
    const next = get(`${base}/professionals/one/availability/overrides`);
    expect(next.request.params.get('fromDate')).toBe('2026-12-25');
    next.flush(page([{ id: 'existing', staffMemberId: 'one', localDate: '2026-12-25',
      timeZone: 'UTC', blocks: [], timeWarnings: [], createdAt: '' }]));
    harness.detectChanges();
    expect(element.textContent).toContain('horario base cerrado');
  });

  it('no consulta horarios por fecha como Professional', async () => {
    const harness = await open('Professional', '/app/tenant/professionals/one/availability/dates');
    expect(harness.routeNativeElement?.textContent).toContain('Solo propietarios y administradores');
    requests.expectNone((req) => req.url.startsWith(`${base}/professionals`));
  });
});
