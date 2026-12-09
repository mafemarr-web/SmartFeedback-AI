# SmartFeedback

Interfaz web de SmartFeedback con servicios de registro e inicio de sesión implementados en Node.js, usando módulos integrados y sin dependencias externas.

## Requisitos

- Node.js 18 o posterior.

## Ejecutar localmente

Desde la carpeta del proyecto:

```bash
npm.cmd start
```

Abre [http://localhost:3000](http://localhost:3000). En PowerShell de Windows usa `npm.cmd` para evitar restricciones de ejecución de scripts. Usa el servidor local para que los formularios puedan comunicarse con la API; no abras los HTML directamente como archivos.

Las cuentas se guardan en `data/users.json`, que se crea al registrar el primer usuario y está excluido de Git. Las contraseñas se guardan como hashes `scrypt`, nunca en texto plano.

## Probar

```bash
npm.cmd test
```

Las pruebas usan una carpeta temporal y no modifican las cuentas locales.

## Servicios y documentación

La API de autenticación está en `server.js`. Sus rutas, validaciones, ejemplos y respuestas están documentados en [docs/auth-api.md](docs/auth-api.md):

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/session`

## Versionamiento

El proyecto ya cuenta con un repositorio Git. Para revisar y registrar los cambios:

```bash
git status
git add .
git commit -m "Implementa registro e inicio de sesión"
```

No agregues `data/users.json` ni archivos `.env` al repositorio.

## Alcance y limitaciones

Este servidor es apropiado para desarrollo y demostración académica. Las sesiones viven en memoria y se pierden al reiniciar el servidor; para producción se necesita un almacén persistente de sesiones y despliegue bajo HTTPS. El dashboard existente conserva sus métricas de ejemplo; su API no forma parte de este alcance.
