# API de registro e inicio de sesión

La API se ejecuta en el mismo servidor que sirve la interfaz. Todas las rutas usan JSON y tienen el prefijo `/api/v1`.

## Registro

`POST /api/v1/auth/register`

Crea una cuenta. El correo se guarda en minúsculas y no puede estar asociado a otra cuenta.

Solicitud:

```json
{
  "nombre": "María Pérez",
  "correo": "maria@example.com",
  "password": "una-clave-segura"
}
```

Validaciones: nombre requerido (solo letras y espacios, máximo 100 caracteres), correo válido y contraseña de 12 a 128 caracteres.

Respuesta `201 Created`:

```json
{
  "usuario": {
    "id": "identificador-uuid",
    "nombre": "María Pérez",
    "correo": "maria@example.com",
    "creadoEn": "2026-12-09T20:00:00.000Z"
  }
}
```

La contraseña nunca se devuelve. Se almacena usando `scrypt` con una sal aleatoria.

## Inicio de sesión

`POST /api/v1/auth/login`

Solicitud:

```json
{
  "correo": "maria@example.com",
  "password": "una-clave-segura"
}
```

Respuesta `200 OK`: devuelve el objeto `usuario` del ejemplo de registro y establece la cookie de sesión `sf_session`. La cookie es `HttpOnly`, `SameSite=Lax` y expira a las ocho horas.

## Consulta de sesión

`GET /api/v1/auth/session`

El navegador envía automáticamente la cookie de sesión. El dashboard usa esta ruta para comprobar la sesión antes de mostrar el panel.

Respuesta `200 OK`: devuelve el objeto `usuario`. Si no existe una sesión válida, responde `401 Unauthorized`.

## Errores

Los errores siguen este formato:

```json
{
  "error": {
    "codigo": "EMAIL_IN_USE",
    "mensaje": "Ya existe una cuenta con ese correo electrónico."
  }
}
```

| Estado | Código | Significado |
|---|---|---|
| `400` | `INVALID_JSON`, `INVALID_NAME`, `INVALID_EMAIL`, `INVALID_PASSWORD`, `INVALID_CREDENTIALS_FORMAT` | Solicitud incompleta o con datos inválidos |
| `401` | `INVALID_CREDENTIALS` | Correo o contraseña incorrectos |
| `401` | `UNAUTHENTICATED` | No hay una sesión válida |
| `409` | `EMAIL_IN_USE` | El correo ya está registrado |
| `413` | `BODY_TOO_LARGE` | El cuerpo de la solicitud supera 10 KB |
