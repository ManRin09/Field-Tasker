import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { roleGuard } from './core/guards/role.guard';

const loadPlaceholder = () =>
  import('./views/shared/route-placeholder-view.component').then(
    (m) => m.RoutePlaceholderViewComponent,
  );

const loadPaymentResult = () =>
  import('./views/shared/payment-result/payment-result-view.component').then(
    (m) => m.PaymentResultViewComponent,
  );

export const routes: Routes = [
  // Rutas públicas (sin authGuard)
  {
    path: '',
    pathMatch: 'full',
    title: 'FieldTasker — Control de Obras, Evidencias y Actas para Campo',
    loadComponent: () =>
      import('./views/home/home-view.component').then((m) => m.HomeViewComponent),
  },
  {
    path: 'planes',
    title: 'Planes — FieldTasker',
    loadComponent: () =>
      import('./views/plans/plans-view.component').then((m) => m.PlansViewComponent),
  },
  {
    path: 'terminos',
    title: 'Términos y Condiciones — FieldTasker',
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Términos y Condiciones',
      description: 'Condiciones generales de uso de la plataforma FieldTasker.',
    },
  },
  {
    path: 'privacidad',
    title: 'Política de Privacidad — FieldTasker',
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Política de Privacidad',
      description: 'Lineamientos de tratamiento y protección de datos en FieldTasker.',
    },
  },
  {
    path: 'pago/exito',
    title: 'Confirmación de pago — FieldTasker',
    loadComponent: loadPaymentResult,
  },
  {
    path: 'billing/result',
    title: 'Confirmación de pago — FieldTasker',
    loadComponent: loadPaymentResult,
  },
  {
    path: 'acceso-denegado',
    title: 'Acceso denegado — FieldTasker',
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Acceso denegado',
      description: 'No cuentas con permisos suficientes para consultar esta sección.',
    },
  },

  // Rutas exclusivas para invitados (guestGuard)
  {
    path: 'login',
    title: 'Iniciar sesión — FieldTasker',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./views/login/login-view.component').then((m) => m.LoginViewComponent),
  },
  {
    path: 'recuperar-contrasena',
    title: 'Recuperar contraseña — FieldTasker',
    canActivate: [guestGuard],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Recuperar contraseña',
      description:
        'Solicita el restablecimiento de acceso al administrador de tu empresa o mediante tu correo corporativo.',
    },
  },
  {
    path: 'registro',
    title: 'Crear cuenta de administrador · FieldTasker',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./views/register/register-view.component').then((m) => m.RegisterViewComponent),
  },

  // Rutas privadas de administración (solo ADMIN)
  {
    path: 'admin',
    title: 'Panel de administración — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Panel de administración',
      description: 'Resumen general de empresa, almacenamiento y operación.',
    },
  },
  {
    path: 'facturacion',
    title: 'Facturación y almacenamiento — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Facturación y almacenamiento',
      description: 'Gestión del plan contratado, cuota real de evidencias y ampliaciones.',
    },
  },
  {
    path: 'usuarios',
    title: 'Usuarios — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Gestión de usuarios',
      description: 'Administración de supervisores y técnicos de tu empresa.',
    },
  },

  // Rutas privadas de gestión operativa (ADMIN y SUPERVISOR)
  {
    path: 'proyectos',
    title: 'Proyectos — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Proyectos',
      description: 'Control de obras, asignaciones y evidencias por proyecto.',
    },
  },
  {
    path: 'actas',
    title: 'Actas PDF — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Actas de entrega',
      description: 'Consulta y descarga de actas firmadas listas para radicar cobros.',
    },
  },
  {
    path: 'cuadrillas',
    title: 'Cuadrillas — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Cuadrillas',
      description: 'Organización de equipos técnicos y accesos por código QR.',
    },
  },

  // Vistas de campo (ADMIN, SUPERVISOR y TECH)
  {
    path: 'campo',
    title: 'Operación en campo — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    loadComponent: loadPlaceholder,
    data: {
      heading: 'Operación en campo',
      description: 'Ejecución de órdenes asignadas, checklists y carga de fotografías.',
    },
  },
];
