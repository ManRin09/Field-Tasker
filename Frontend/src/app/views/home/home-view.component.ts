import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../components/layout/footer/footer.component';
import { NavbarComponent } from '../../components/layout/navbar/navbar.component';
import { StorageSavingsBannerComponent } from '../../components/storage/storage-savings-banner/storage-savings-banner.component';
import { HomeBenefit } from '../../models/home-benefit.model';

@Component({
  selector: 'app-home-view',
  imports: [RouterLink, NavbarComponent, FooterComponent, StorageSavingsBannerComponent],
  templateUrl: './home-view.component.html',
  styleUrl: './home-view.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class HomeViewComponent {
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
