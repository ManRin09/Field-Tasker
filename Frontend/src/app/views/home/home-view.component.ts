import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../components/layout/footer/footer.component';
import { NavbarComponent } from '../../components/layout/navbar/navbar.component';
import { WorkOrderPreviewCardComponent } from '../../components/orders/work-order-preview-card/work-order-preview-card.component';
import { StorageSavingsBannerComponent } from '../../components/storage/storage-savings-banner/storage-savings-banner.component';
import { HomeBenefit } from '../../models/home-benefit.model';
import { WorkOrderPreview } from '../../models/work-order-preview.model';

@Component({
  selector: 'app-home-view',
  imports: [
    RouterLink,
    NavbarComponent,
    FooterComponent,
    WorkOrderPreviewCardComponent,
    StorageSavingsBannerComponent,
  ],
  templateUrl: './home-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class HomeViewComponent {
  protected readonly featuredOrder: WorkOrderPreview = {
    documentLabel: 'Acta de entrega en sitio',
    code: 'OT-4092',
    projectLabel: 'Proyecto',
    projectName: 'Nodo Norte — Fibra & CCTV',
    crewLabel: 'Cuadrilla',
    crewName: 'Equipo 04 · 3 Técnicos',
    checklistLabel: 'Checklist de cierre',
    checklistItems: [
      {
        id: 'cctv-domes',
        label: 'Instalación de 6 cámaras domo IP',
        photoCount: 6,
        completed: true,
      },
      {
        id: 'fiber-cert',
        label: 'Tendido y certificación fibra óptica',
        photoCount: 4,
        completed: true,
      },
      {
        id: 'electrical-panel',
        label: 'Tablero eléctrico y pruebas',
        photoCount: 3,
        completed: true,
      },
    ],
    signatureLabel: 'Firma del cliente',
    signature: {
      clientName: 'Ing. Carlos Mendoza',
      signedNote: 'Recibido conforme · 14:32 hrs',
    },
  };

  protected readonly benefits: readonly HomeBenefit[] = [
    {
      id: 'qr-join',
      title: 'Unión rápida por código o QR',
      description:
        'Sus técnicos se suman a cada proyecto escaneando un código QR en segundos, sin configuraciones complejas.',
    },
    {
      id: 'ordered-evidences',
      title: 'Evidencias ordenadas por obra',
      description:
        'Cada fotografía y avance queda clasificado automáticamente en la carpeta del proyecto correspondiente.',
    },
    {
      id: 'screen-signature',
      title: 'Cierre con firma en pantalla',
      description:
        'El cliente valida los trabajos directamente en el dispositivo del supervisor al finalizar la jornada.',
    },
    {
      id: 'pdf-billing',
      title: 'Actas PDF listas para cobro',
      description:
        'Exporte el reporte completo con evidencias y firma para radicar su cuenta de cobro el mismo día.',
    },
    {
      id: 'offline-mobile',
      title: 'App móvil sin conexión',
      description:
        'Sus técnicos pueden cargar fotografías y actualizar el estado de sus tareas directamente desde el celular, incluso en zonas sin señal o sin conexión a internet.',
    },
  ];
}
