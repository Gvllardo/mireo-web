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
        loadComponent: placeholder,
        data: {
          title: 'Aceptar invitación',
          description: 'La aceptación de invitaciones estará disponible próximamente.',
        },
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
        loadComponent: placeholder,
        data: {
          title: 'Inicio',
          description: 'Este espacio estará disponible cuando conectemos tu negocio.',
        },
      },
      {
        path: 'services',
        title: 'Servicios · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Servicios',
          description: 'La gestión de servicios estará disponible próximamente.',
        },
      },
      {
        path: 'professionals',
        title: 'Profesionales · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Profesionales',
          description: 'La gestión de profesionales estará disponible próximamente.',
        },
      },
      {
        path: 'availability',
        title: 'Disponibilidad · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Disponibilidad',
          description: 'La gestión de disponibilidad estará disponible próximamente.',
        },
      },
      {
        path: 'bookings',
        title: 'Reservas · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Reservas',
          description: 'La gestión de reservas estará disponible próximamente.',
        },
      },
      {
        path: 'settings',
        title: 'Configuración · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Configuración',
          description: 'La configuración del negocio estará disponible próximamente.',
        },
      },
    ],
  },
  {
    path: 'reservar/:slug',
    loadComponent: () => import('./layouts/public-layout').then((module) => module.PublicLayout),
    children: [
      {
        path: '',
        title: 'Reservar · Mireo',
        loadComponent: placeholder,
        data: {
          title: 'Reserva tu momento',
          description: 'La reserva en línea estará disponible próximamente.',
        },
      },
    ],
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
