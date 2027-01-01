import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { roleGuard } from './core/guards/role.guard';
import { AuthService } from './core/services/auth.service';

const loadPlaceholder = () =>
  import('./views/shared/route-placeholder-view.component').then(
    (m) => m.RoutePlaceholderViewComponent,
  );

const loadPaymentResult = () =>
  import('./views/shared/payment-result/payment-result-view.component').then(
    (m) => m.PaymentResultViewComponent,
  );

const loadJoinInvite = () =>
  import('./views/shared/join-invite/join-invite-view.component').then(
    (m) => m.JoinInviteViewComponent,
  );

const loadJoinWaitingRoom = () =>
  import('./views/shared/join-waiting/join-waiting-view.component').then(
    (m) => m.JoinWaitingViewComponent,
  );

const loadLogin = () =>
  import('./views/login/login-view.component').then((m) => m.LoginViewComponent);

const loadProjectsList = () =>
  import('./views/projects/projects-list-view.component').then((m) => m.ProjectsListViewComponent);

const loadProjectDetail = () =>
  import('./views/projects/project-detail/project-detail-view.component').then(
    (m) => m.ProjectDetailViewComponent,
  );

const projectDetailChildren: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [
      authGuard,
      (route) => {
        const authService = inject(AuthService);
        const router = inject(Router);
        if (authService.getCurrentUser()?.role === 'TECH') {
          const projectId = route.parent?.paramMap.get('id');
          if (projectId) {
            return router.createUrlTree(['/projects', projectId, 'actas']);
          }
        }
        return true;
      },
    ],
    data: { section: 'resumen' },
    children: [],
  },
  {
    path: 'cuadrillas',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    data: { section: 'cuadrillas' },
    children: [],
  },
  {
    path: 'tareas',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    data: { section: 'tareas' },
    children: [],
  },
  {
    path: 'actas',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    data: { section: 'actas' },
    children: [],
  },
  {
    path: 'evidencias',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    data: { section: 'evidencias' },
    children: [],
  },
  {
    path: 'ubicacion',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    data: { section: 'ubicacion' },
    children: [],
  },
  {
    path: 'configuracion',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    data: { section: 'configuracion' },
    children: [],
  },
];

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
    path: 'unirse/espera',
    title: 'Sala de espera — FieldTasker',
    canActivate: [authGuard],
    loadComponent: loadJoinWaitingRoom,
  },
  {
    path: 'unirse',
    title: 'Unirse al proyecto — FieldTasker',
    loadComponent: loadJoinInvite,
  },
  {
    path: 'unirse/:code',
    title: 'Unirse al proyecto — FieldTasker',
    loadComponent: loadJoinInvite,
  },
  {
    path: 'join/espera',
    title: 'Sala de espera — FieldTasker',
    canActivate: [authGuard],
    loadComponent: loadJoinWaitingRoom,
  },
  {
    path: 'join',
    title: 'Unirse al proyecto — FieldTasker',
    loadComponent: loadJoinInvite,
  },
  {
    path: 'join/:code',
    title: 'Unirse al proyecto — FieldTasker',
    loadComponent: loadJoinInvite,
  },
  {
    path: 'invitacion/:code',
    title: 'Unirse al proyecto — FieldTasker',
    loadComponent: loadJoinInvite,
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
    path: 'auth/login',
    title: 'Iniciar sesión — FieldTasker',
    canActivate: [guestGuard],
    loadComponent: loadLogin,
  },
  {
    path: 'login',
    title: 'Iniciar sesión — FieldTasker',
    canActivate: [guestGuard],
    loadComponent: loadLogin,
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
    title: 'Mis proyectos — FieldTasker',
    canActivate: [
      authGuard,
      roleGuard(['ADMIN']),
      () => inject(Router).createUrlTree(['/projects']),
    ],
    loadComponent: loadProjectsList,
  },
  {
    path: 'facturacion',
    title: 'Facturación y almacenamiento — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: () =>
      import('./views/billing/billing-subscription-view.component').then(
        (m) => m.BillingSubscriptionViewComponent,
      ),
  },
  {
    path: 'billing',
    title: 'Facturación y suscripción — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: () =>
      import('./views/billing/billing-subscription-view.component').then(
        (m) => m.BillingSubscriptionViewComponent,
      ),
  },
  {
    path: 'suscripcion-vencida',
    title: 'Suscripción vencida — FieldTasker',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./views/shared/subscription-blocked/subscription-blocked-view.component').then(
        (m) => m.SubscriptionBlockedViewComponent,
      ),
  },
  {
    path: 'usuarios',
    title: 'Gestión de supervisores y técnicos — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadComponent: () =>
      import('./views/users/users-management-view.component').then(
        (m) => m.UsersManagementViewComponent,
      ),
  },

  // Rutas privadas de proyectos y detalle de proyecto (JWT + roles + tenant)
  {
    path: 'projects',
    title: 'Mis proyectos — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    loadComponent: loadProjectsList,
  },
  {
    path: 'projects/:id',
    title: 'Detalle de proyecto — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    loadComponent: loadProjectDetail,
    children: projectDetailChildren,
  },
  {
    path: 'proyectos',
    title: 'Mis proyectos — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    loadComponent: loadProjectsList,
  },
  {
    path: 'proyectos/:id',
    title: 'Detalle de proyecto — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR', 'TECH'])],
    loadComponent: loadProjectDetail,
    children: projectDetailChildren,
  },
  {
    path: 'actas',
    title: 'Actas PDF — FieldTasker',
    canActivate: [authGuard, roleGuard(['ADMIN', 'SUPERVISOR'])],
    loadComponent: () =>
      import('./views/actas/actas-view.component').then((m) => m.ActasViewComponent),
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
