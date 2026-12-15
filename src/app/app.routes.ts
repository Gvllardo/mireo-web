import { Routes } from '@angular/router';
import { authenticatedGuard } from './core/auth/authenticated.guard';
import { tenantAccessGuard } from './core/auth/tenant-access.guard';

const placeholder = () =>
  import('./features/foundation/placeholder-page').then((module) => module.PlaceholderPage);

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Mireo · Gestión de reservas con calma',
    loadComponent: () => import('./features/home/home-page').then((module) => module.HomePage),
  },
  {
    path: 'auth',
    loadComponent: () => import('./layouts/auth-layout').then((module) => module.AuthLayout),
    children: [
      {
        path: 'login',
        title: 'Iniciar sesión · Mireo',
        loadComponent: () =>
          import('./features/auth/login-page').then((module) => module.LoginPage),
      },
      {
        path: 'register',
        title: 'Crear cuenta · Mireo',
        loadComponent: () =>
          import('./features/auth/register-page').then((module) => module.RegisterPage),
      },
      {
        path: 'confirm-email',
        title: 'Confirmar correo · Mireo',
        loadComponent: () =>
          import('./features/auth/confirm-email-page').then((module) => module.ConfirmEmailPage),
      },
      {
        path: 'unavailable',
        title: 'Sesión no disponible · Mireo',
        loadComponent: () =>
          import('./features/auth/unavailable-page').then((module) => module.UnavailablePage),
      },
    ],
  },
  {
    path: 'invitations/accept',
    loadComponent: () => import('./layouts/auth-layout').then((module) => module.AuthLayout),
    children: [
      {
        path: '',
        title: 'Aceptar invitación · Mireo',
        loadComponent: () =>
          import('./features/auth/accept-invitation-page').then((module) => module.AcceptInvitationPage),
      },
    ],
  },
  {
    path: 'negocios',
    canActivate: [authenticatedGuard],
    loadComponent: () => import('./layouts/app-layout').then((module) => module.AppLayout),
    children: [
      {
        path: 'crear',
        title: 'Crear negocio · Mireo',
        loadComponent: () =>
          import('./features/businesses/create-business-page').then(
            (module) => module.CreateBusinessPage,
          ),
      },
      {
        path: '',
        title: 'Tus negocios · Mireo',
        loadComponent: () =>
          import('./features/businesses/businesses-page').then((module) => module.BusinessesPage),
      },
    ],
  },
  {
    path: 'app/:tenantId',
    canActivate: [authenticatedGuard, tenantAccessGuard],
    loadComponent: () => import('./layouts/app-layout').then((module) => module.AppLayout),
    children: [
      {
        path: 'dashboard',
        title: 'Inicio · Mireo',
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((module) => module.DashboardPage),
      },
      {
        path: 'services',
        title: 'Servicios · Mireo',
        loadComponent: () =>
          import('./features/services/services-page').then((module) => module.ServicesPage),
      },
      {
        path: 'services/new',
        title: 'Nuevo servicio · Mireo',
        loadComponent: () =>
          import('./features/services/service-form-page').then((module) => module.ServiceFormPage),
      },
      {
        path: 'services/:serviceId/edit',
        title: 'Editar servicio · Mireo',
        loadComponent: () =>
          import('./features/services/service-form-page').then((module) => module.ServiceFormPage),
      },
      {
        path: 'professionals',
        title: 'Profesionales · Mireo',
        loadComponent: () =>
          import('./features/professionals/professionals-page').then((module) => module.ProfessionalsPage),
      },
      {
        path: 'professionals/:staffMemberId',
        title: 'Gestionar profesional · Mireo',
        loadComponent: () =>
          import('./features/professionals/professional-detail-page').then((module) => module.ProfessionalDetailPage),
      },
      {
        path: 'professionals/:staffMemberId/availability/exceptions',
        title: 'Excepciones de disponibilidad · Mireo',
        loadComponent: () =>
          import('./features/professionals/professional-exceptions-page').then((module) => module.ProfessionalExceptionsPage),
      },
      {
        path: 'professionals/:staffMemberId/availability/dates',
        title: 'Horarios por fecha · Mireo',
        loadComponent: () =>
          import('./features/professionals/professional-dates-page').then((module) => module.ProfessionalDatesPage),
      },
      {
        path: 'availability',
        title: 'Disponibilidad · Mireo',
        loadComponent: () =>
          import('./features/professionals/availability-page').then((module) => module.AvailabilityPage),
      },
      {
        path: 'availability/me',
        title: 'Mi disponibilidad · Mireo',
        data: { ownAvailability: true },
        loadComponent: () =>
          import('./features/professionals/professional-detail-page').then((module) => module.ProfessionalDetailPage),
      },
      {
        path: 'availability/me/exceptions',
        title: 'Mis excepciones · Mireo',
        data: { ownAvailability: true },
        loadComponent: () =>
          import('./features/professionals/professional-exceptions-page').then((module) => module.ProfessionalExceptionsPage),
      },
      {
        path: 'availability/me/dates',
        title: 'Mis horarios por fecha · Mireo',
        data: { ownAvailability: true },
        loadComponent: () =>
          import('./features/professionals/professional-dates-page').then((module) => module.ProfessionalDatesPage),
      },
      {
        path: 'bookings',
        title: 'Reservas · Mireo',
        loadComponent: () =>
          import('./features/agenda/agenda-page').then((module) => module.AgendaPage),
      },
      {
        path: 'settings',
        title: 'Configuración · Mireo',
        loadComponent: () =>
          import('./features/settings/settings-page').then((module) => module.SettingsPage),
      },
    ],
  },
  {
    path: 'seguimiento/:bookingId/:slug',
    title: 'Seguimiento de reserva · Mireo',
    loadComponent: () =>
      import('./features/public-business/public-booking-tracking').then(
        (module) => module.PublicBookingTracking,
      ),
  },
  {
    path: 'reservar/:slug',
    title: 'Reservar · Mireo',
    loadComponent: () =>
      import('./features/public-business/public-business-page').then((module) => module.PublicBusinessPage),
  },
  {
    path: 'bookings',
    loadComponent: () => import('./layouts/public-layout').then((module) => module.PublicLayout),
    children: [
      {
        path: '',
        title: 'Tu reserva · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Tu reserva',
          description: 'La consulta de reservas estará disponible próximamente.',
        },
      },
    ],
  },
  {
    path: ':slug',
    pathMatch: 'full',
    title: 'Reservar · Mireo',
    loadComponent: () =>
      import('./features/public-business/public-business-page').then((module) => module.PublicBusinessPage),
  },
  {
    path: '**',
    loadComponent: () => import('./layouts/public-layout').then((module) => module.PublicLayout),
    children: [
      {
        path: '',
        title: 'Página no encontrada · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Página no encontrada',
          description: 'La página que buscas no está disponible.',
        },
      },
    ],
  },
];
