# MireoWeb

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.33.

## Fundación de Mireo

El registro, la confirmación de correo y la sesión usan los endpoints reales de
identidad. Las rutas `/negocios` y `/app/:tenantId/...` requieren una sesión;
la autorización de negocio y roles sigue correspondiendo al backend. La selección
de negocio, invitaciones y reservas siguen siendo pantallas provisionales.

- `src/app/core/http`: credenciales y clasificación de errores para la API configurada.
- `src/app/core/auth`: sesión, guard y captura del enlace de confirmación.
- `src/app/features/auth`: formularios y estados de autenticación.
- `src/app/shared`: piezas visuales compartidas.
- `src/app/layouts`: estructuras de autenticación, aplicación y experiencia pública.
- `src/app/features/foundation`: página provisional reutilizada por las rutas lazy.
- `src/styles`: tokens visuales globales.
- `src/environments`: URL pública de la API. Desarrollo usa
  `http://localhost:5217/api/v1`; producción usa `/api/v1` en el mismo origen.
  El despliegue de producción debe enrutar ese prefijo a la API.

El cliente obtiene `/auth/csrf` y conserva el token exclusivamente en memoria;
el interceptor lo envía en `X-CSRF-TOKEN` para mutaciones de la API. Una respuesta
`csrf_validation_failed` invalida el token y requiere un nuevo intento explícito.
Tras iniciar o cerrar sesión se invalida el token anterior. La protección XSRF
predeterminada de Angular está desactivada porque no corresponde a este contrato.
Los interceptores no agregan credenciales ni transforman errores fuera de la URL
base configurada. La configuración de entornos no debe contener secretos.

Al iniciar se consulta `/auth/me`: un `401` indica sesión anónima y un fallo
de conexión o servidor muestra una pantalla de recuperación, sin fingir que la
sesión expiró. Sin tenant activo se vuelve a `/negocios`; no se selecciona una
membership automáticamente. El fragmento del enlace de confirmación se captura
antes de iniciar el router y se elimina de la dirección sin persistir el token.

La API solo encola la notificación de registro: no se encontró un despachador de
correo en su código fuente. Para recibir enlaces reales hace falta procesar esa
cola mediante un servicio de entrega. No hay endpoint de recuperación de contraseña.
Para desarrollo, el backend admite por defecto el origen `http://localhost:4200`;
otros orígenes requieren configurar CORS y `Email:FrontendBaseUrl` en el backend.
En producción, las cookies y CORS deben configurarse para el origen real.

No se han agregado dependencias. Antes de incorporar una nueva, evaluar su
compatibilidad, mantenimiento, seguridad, licencia comercialmente compatible,
dependencias transitivas y tamaño. Priorizar MIT, Apache-2.0 e ISC; evitar GPL,
AGPL y licencias comerciales o restrictivas sin aprobación explícita.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
