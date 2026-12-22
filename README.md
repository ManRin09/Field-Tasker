# FieldTasker

**FieldTasker** es una plataforma SaaS B2B de gestión de servicios en campo (*Field Service Management*) diseñada para cuadrillas técnicas de **CCTV, redes eléctricas, telecomunicaciones y mantenimiento general**. Permite centralizar órdenes de trabajo, checklists dinámicos, evidencias fotográficas optimizadas y generación de actas en PDF.

---

## Arquitectura y Stack Tecnológico

* **Backend:** NestJS (TypeScript) con arquitectura modular/por capas, API REST, validación con `class-validator` y autenticación JWT.
* **Frontend:** Angular (TypeScript) con diseño industrial/neo-brutalista (`border-radius: 0px`, modo oscuro) y Tailwind CSS.
* **Base de Datos:** PostgreSQL (multi-tenant a nivel de base de datos mediante `tenant_id` / `empresa_id`).
* **Almacenamiento de Archivos:** Abstracción desacoplada por disco (`local` en VPS o `s3`/`r2` en Cloudflare R2 / Backblaze B2 / Azure Blob Storage) con registro real de bytes en BD.
* **Optimización de Evidencias:** Compresión de imágenes a formato `.webp` (~200–350 KB) para ahorrar espacio y acelerar la carga en campo.

---

## Modelo de Negocio (SaaS B2B)

| Plan | Precio Mensual | Almacenamiento Base | Alcance |
| :--- | :--- | :--- | :--- |
| **Básico** | $20 USD | 10 GB | Órdenes de trabajo, checklists estándar, fotos `.webp`, firma digital y acta PDF. |
| **Pro** | $60 USD | 50 GB | Todo lo del Básico + modo offline, checklists dinámicos JSON, logo corporativo en PDF y geolocalización. |
| **Pro Plus** | $120 USD | 150 GB | Todo lo del Pro + portal de consulta para clientes, historial por activo/sede y reportes avanzados. |

* **Add-ons de Almacenamiento:** Paquetes acumulables de `+25 GB ($6/mes)`, `+100 GB ($18/mes)`, `+250 GB ($38/mes)` y `+500 GB ($65/mes)`.
* **Política de Cuota:** Se descuenta el peso **real** almacenado tras la compresión. Al llegar al 100%, se bloquean nuevas subidas sin borrar archivos existentes (modo solo lectura de evidencias).

---

## Estructura del Repositorio

```text
fieldtasker/
├── backend/          # API REST en NestJS + PostgreSQL
│   ├── src/
│   │   ├── modules/  # auth, tenants, users, work-orders, checklists, evidences, billing
│   │   ├── common/   # guards, interceptors, filters, storage adapters
│   │   └── main.ts
│   └── .env.example
├── frontend/         # Aplicación web en Angular
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/      # auth guards, interceptors, api services
│   │   │   ├── shared/    # componentes reutilizables
│   │   │   └── features/  # dashboard, orders, checklists, storage-billing
│   └── angular.json
├── AGENTS.md
├── GEMINI.md
└── README.md