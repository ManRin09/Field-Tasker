import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterComponent } from '../../components/layout/footer/footer.component';
import { NavbarComponent } from '../../components/layout/navbar/navbar.component';
import { PlanCardComponent } from '../../components/pricing/plan-card/plan-card.component';
import { PricingPlan } from '../../models/pricing-plan.model';

@Component({
  selector: 'app-plans-view',
  imports: [RouterLink, NavbarComponent, FooterComponent, PlanCardComponent],
  templateUrl: './plans-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class PlansViewComponent {
  protected readonly plans: readonly PricingPlan[] = [
    {
      id: 'lite',
      slug: 'lite',
      name: 'Lite',
      description:
        'Para cuadrillas pequeñas de CCTV y redes que ordenan sus partes diarios y entregas.',
      highlighted: false,
      ctaLabel: 'Comenzar con Lite',
      features: [
        'Hasta 5 técnicos en terreno',
        'Gestión base de proyectos, tareas y actas',
        'Invitaciones por código alfanumérico',
        '10 GB con compresión inteligente a .webp',
      ],
      monthlyPrice: 20,
      monthlyBillingNote: 'Facturación mensual de $20',
    },
    {
      id: 'pro',
      slug: 'pro',
      name: 'Pro',
      badge: 'RECOMENDADO',
      description:
        'Control total para empresas con múltiples frentes de obra eléctricos o de telecomunicaciones.',
      highlighted: true,
      ctaLabel: 'Comenzar con Pro',
      features: [
        'Hasta 20 técnicos en terreno',
        'Carpetas jerárquicas en Actas y Firmas',
        'Códigos QR y descarga multiformato',
        '50 GB con almacenamiento inteligente',
      ],
      monthlyPrice: 60,
      monthlyBillingNote: 'Facturación mensual de $60',
    },
    {
      id: 'pro-plus',
      slug: 'pro-plus',
      name: 'Pro Plus',
      description:
        'Para contratistas regionales con alta exigencia documental, múltiples cuadrillas y auditorías.',
      highlighted: false,
      ctaLabel: 'Comenzar con Pro Plus',
      features: [
        'Técnicos ilimitados en terreno',
        'Máxima trazabilidad y mejora perceptual al exportar',
        'Soporte prioritario',
        '150 GB inteligentes',
      ],
      monthlyPrice: 120,
      monthlyBillingNote: 'Facturación mensual de $120',
    },
  ];
}
