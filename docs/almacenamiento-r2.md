# Almacenamiento de fotos y archivos en Cloudflare R2

Las fotos y PDF que se adjuntan a los eventos de la bitácora se guardan fuera
de la base de datos. En producción conviene un servicio de almacenamiento, porque
muchos hostings borran el disco del servidor en cada despliegue.

Se recomienda **Cloudflare R2**: es compatible con S3, no cobra la descarga de
archivos y tiene una capa gratuita (verificá los límites vigentes en la página
de precios de Cloudflare). También funciona con AWS S3 o MinIO.

## 1. Crear la cuenta y el bucket

1. Crear una cuenta en Cloudflare e ingresar al panel.
2. En el menú, entrar a **R2 Object Storage**. La primera vez pide activar R2 y
   cargar un medio de pago, aunque se use solo la capa gratuita.
3. **Create bucket** → nombre `agro-adjuntos` (o el que prefieras) → ubicación
   automática → crear. El bucket debe quedar **privado** (es el valor por
   defecto): la API entrega los archivos solo a usuarios con acceso.

## 2. Crear las credenciales

1. En R2, **Manage R2 API Tokens** → **Create API token**.
2. Permisos: **Object Read & Write**, limitado al bucket `agro-adjuntos`.
3. Al crearlo se muestran el **Access Key ID**, el **Secret Access Key** y el
   endpoint `https://<ID_DE_CUENTA>.r2.cloudflarestorage.com`. Copiarlos: la
   clave secreta no se vuelve a mostrar.

## 3. Configurar el backend

En las variables de entorno del servidor (no en el repositorio):

```bash
STORAGE_DRIVER=s3
S3_ENDPOINT=https://<ID_DE_CUENTA>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=agro-adjuntos
S3_ACCESS_KEY_ID=<access key id>
S3_SECRET_ACCESS_KEY=<secret access key>
```

## 4. Verificar

```bash
cd backend
npm run storage:check
```

Debe responder `Subido`, `Leído correctamente` y `Borrado`. Si las credenciales
faltan, la API no arranca e indica qué variable falta.

## Archivos ya cargados en disco

Si antes se usó el driver local, los archivos de `STORAGE_DIR` se copian al
bucket con la misma ruta (por ejemplo `farm-1/2026-12/<uuid>.jpg`), por ejemplo
con `rclone` o la consola de Cloudflare. Las claves guardadas en la base no
cambian.
