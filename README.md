# Agro Gestión

Plataforma de gestión agropecuaria (ganadería, agricultura y administración) de MB Software.

| Carpeta | Contenido |
| --- | --- |
| `backend/` | API REST: Node.js (ESM), Express 5, MySQL 8, Zod |
| `backend/migrations/` | Esquema versionado de la base (SQL) |
| `frontend/` | Aplicación web: React 19, Vite, React Router |
| `docs/` | Arquitectura, despliegue y decisiones técnicas |
| `test-esp32-client.js` | Simulador del firmware de la balanza ESP32 |

## Puesta en marcha local

Requisitos: Node 20+ y MySQL 8.

```bash
# 1. API
cd backend
cp .env.example .env          # completar credenciales de la base y JWT_SECRET
npm install
npm run migrate               # crea o actualiza el esquema
npm run user:create -- --email vos@campo.com --password "Segura123" \
  --name "Tu nombre" --client 1 --role OWNER
npm run dev                   # http://localhost:3000

# 2. Web
cd ../frontend
npm install
npm run dev                   # http://localhost:5173
```

Con una base vacía, cargá antes al menos un cliente y un establecimiento
(`clients`, `farms`): el usuario se asocia a un cliente.

## Comandos del backend

| Comando | Qué hace |
| --- | --- |
| `npm run migrate` | Aplica las migraciones pendientes |
| `npm run migrate -- status` | Muestra qué migraciones están aplicadas |
| `npm run migrate -- down` | Revierte la última migración |
| `npm run user:create -- …` | Crea un usuario o le agrega una membresía |
| `npm run device:create -- …` | Registra una balanza/dispositivo y muestra su clave |
| `npm run weighings:audit` | Informa pesajes repetidos o implausibles (`-- --apply` los anula) |
| `npm run storage:check` | Verifica el almacenamiento de adjuntos (sube, lee y borra un archivo de prueba) |
| `npm test` | Tests unitarios; con `TEST_DB_NAME=agro_test` también los de integración |

## Documentación

- [Despliegue (Fases 0 a 3)](docs/despliegue.md): pasos para actualizar producción.
- [Arquitectura y modelo de datos](docs/arquitectura.md): establecimientos, roles, pesajes, trazabilidad.
- [Registro de decisiones y pendientes](docs/decisiones.md)
- [Almacenamiento de fotos en Cloudflare R2](docs/almacenamiento-r2.md)
