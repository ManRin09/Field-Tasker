### 2. `AGENTS.md`

```markdown
# AGENTS.md — FieldTasker

Instrucciones y convenciones obligatorias para cualquier agente de IA o desarrollador que trabaje en este repositorio.

## Stack & Arquitectura
* **Backend:** NestJS (TypeScript). Seguir arquitectura modular y separación clara de responsabilidades: `Controller` -> `Service` -> `Repository/ORM`.
* **Frontend:** Angular (TypeScript, Standalone Components recomendados) con Tailwind CSS.
* **Base de Datos:** PostgreSQL.
* **Multi-tenancy:** Estricto por `tenant_id` (`empresa_id`). **Toda** consulta de lectura, actualización o borrado en tablas operativas debe filtrar por el `tenant_id` del usuario autenticado (extraído del JWT, nunca confiado ciegamente desde el body del request).

## Reglas de Código (Backend — NestJS)
1. **Validación:** Usar DTOs con `class-validator` y `class-transformer` en todos los endpoints de entrada. Habilitar `ValidationPipe` global con `whitelist: true` y `forbidNonWhitelisted: true`.
2. **Almacenamiento de Evidencias:**
   * Nunca asumir que los archivos viven para siempre en el disco local.
   * Guardar en BD: `ruta_archivo` (relativa), `disk` (`local`, `r2`, `s3`), `mime_type` y `tamano_bytes` (siempre el tamaño **después** de la compresión a `.webp` o procesamiento).
   * Validar tipo MIME y límite máximo de subida (`MAX_UPLOAD_MB`, por defecto 10 MB) antes de procesar.
3. **Manejo de Cuotas:** Antes de aceptar una nueva evidencia, verificar en base de datos que:
   `bytes_usados + bytes_nuevo_archivo <= (storage_base_gb + storage_extra_gb) * 1024^3`.
   Si excede, responder `403 Forbidden` o `402 Payment Required` con un mensaje claro. Nunca borrar archivos automáticamente al vencer un add-on.
4. **Migraciones:** No usar `synchronize: true` en producción. Todo cambio de esquema debe ir en una migración explícita.
5. **Seguridad:** No exponer secretos en el código. Usar variables de entorno. Configurar CORS explícitamente hacia el dominio del frontend.

## Reglas de Diseño (Frontend — Angular)
1. **Estética:** Interfaz industrial/técnica, limpia y de alto contraste (modo oscuro por defecto o paleta sobria).
2. **Geometría:** **Esquinas estrictas de 90 grados (`border-radius: 0px`)** en botones, tarjetas, modales, inputs y badges. No usar bordes redondeados genéricos.
3. **UX de Campo:** Los flujos de técnico (checklist, subir foto, firmar, cerrar orden) deben ser rápidos, directos y con botones grandes fáciles de tocar en móvil.
4. **Dashboard de Almacenamiento:** Mostrar barra de progreso usando el peso **real** almacenado en el servidor y alertas visuales en el 80%, 95% y 100% de consumo.

## Flujo de Trabajo y Comandos
* Backend dev: `cd backend && npm run start:dev`
* Backend build: `cd backend && npm run build`
* Frontend dev: `cd frontend && npm start`
* Frontend build: `cd frontend && npm run build`
* **Verificación:** Antes de dar por terminada una tarea, comprobar que tanto el build del backend como el del frontend compilan sin errores de TypeScript.