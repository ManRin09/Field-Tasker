# GEMINI.md — Contexto de FieldTasker

Este archivo resume el contexto de negocio, técnico y de preferencias para asistir en el desarrollo de **FieldTasker** de forma precisa y sin rodeos.

## ¿Qué es FieldTasker?
SaaS B2B para gestión de operaciones en campo (empresas de CCTV, redes eléctricas, telecomunicaciones y mantenimiento). Resuelve la pérdida de evidencias en WhatsApp y agiliza la entrega de actas PDF firmadas para que las empresas puedan facturar más rápido.

## Stack Actual (Decisión Final)
* **Backend:** NestJS (TypeScript) + PostgreSQL.
* **Frontend:** Angular (TypeScript) + Tailwind CSS.
* **Infraestructura:**
  * *Beta:* Render + Neon.
  * *Producción SaaS:* VPS Linux (Ubuntu 24.04 LTS, Nginx, Certbot SSL, UFW, Fail2ban) con escalamiento futuro de archivos hacia Cloudflare R2 / Backblaze B2 / S3 / Azure Blob Storage.

## Preferencias Técnicas y de Estilo del Proyecto
* **Arquitectura limpia y pragmática:** Separación clara de capas, monolito modular (sin microservicios prematuros).
* **Multi-tenancy por BD:** Todas las entidades operativas pertenecen a una empresa (`tenant_id`).
* **Imágenes y PDFs:** Compresión de fotos a `.webp` (~1600px ancho, calidad ~80%, ~200–350 KB). La cuota de almacenamiento descuenta únicamente el peso real guardado en disco/bucket, nunca el archivo crudo original.
* **UI/UX:** Modo oscuro/industrial, **esquinas rectas (`border-radius: 0px`)**, sin estilos genéricos con sombras excesivas ni bordes redondeados.
* **Tono de respuesta:** Directo, técnico, enfocado en arquitectura, flujos de datos y código mantenible. Evitar explicaciones innecesarias sobre conceptos básicos ya dominados.

## Reglas de Negocio Clave
* **Planes:** Básico ($20/mes, 10 GB), Pro ($60/mes, 50 GB), Pro Plus ($120/mes, 150 GB).
* **Add-ons de almacenamiento:** +25 GB ($6/mes), +100 GB ($18/mes), +250 GB ($38/mes), +500 GB ($65/mes).
* **Comportamiento al 100% de cuota:** Modo solo lectura para evidencias (permite ver/descargar todo, bloquea nuevas subidas hasta ampliar plan o liberar espacio).