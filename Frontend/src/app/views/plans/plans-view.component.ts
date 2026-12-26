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
      id: 'basic',
      slug: 'basico',
      name: 'Básico',
      description:
        'Para cuadrillas pequeñas de CCTV y redes que ordenan sus partes diarios y entregas.',
      highlighted: false,
      ctaLabel: 'Comenzar con Básico',
      features: [
        'Hasta 5 técnicos en terreno',
        'Órdenes de trabajo y checklists',
        'Firma en pantalla y actas PDF',
        '20 GB con compresión inteligente de fotos',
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
        'Acceso a proyectos por código o QR',
        'Firma en pantalla y actas PDF',
        '100 GB con almacenamiento inteligente sin perder nitidez',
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
        'Acceso por QR y plantillas por cliente',
        'Exportación masiva de evidencias y actas',
        '300 GB inteligentes y soporte prioritario',
      ],
      monthlyPrice: 120,
      monthlyBillingNote: 'Facturación mensual de $120',
    },
  ];
}
