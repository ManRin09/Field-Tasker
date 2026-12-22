import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'FieldTasker — Control de Obras, Evidencias y Actas para Campo',
    loadComponent: () =>
      import('./views/home/home-view.component').then((m) => m.HomeViewComponent),
  },
];
