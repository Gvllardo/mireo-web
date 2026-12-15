# MireoWeb

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.33.

## Fundación de Mireo

El registro, la confirmación de correo y la sesión usan los endpoints reales de
identidad. `/negocios` consulta los negocios de la cuenta y `/negocios/crear`
guía la selección de categoría, los datos iniciales y la confirmación antes de
crear el negocio mediante la API. `/app/:tenantId/dashboard` presenta el resumen
del negocio y `/app/:tenantId/bookings` su agenda y reservas reales.

### Configuración del negocio

`/app/:tenantId/settings` consulta `GET /tenants/{id}/configuration`. Owner puede
guardar datos públicos, contacto, slug, zona horaria, políticas de reserva y publicación mediante
`PUT` en la misma ruta; Administrator solo puede consultar y Professional no
tiene acceso. La API valida el contexto y los permisos. Cada actualización
reemplaza la configuración completa: el cliente consulta la versión más reciente
antes de guardar y conserva los campos no editados. Sin control de concurrencia
en la API aún es posible sobrescribir cambios realizados entre la lectura y el PUT.
Ante un fallo de red al guardar, recarga antes de reintentar.

Las políticas incluyen anticipación máxima (1–60 días), expiración de solicitudes
pendientes, permiso de cancelación y su plazo mínimo para reservas confirmadas,
y permiso de solicitudes de cambio de horario o datos de contacto. El backend
aplica estas reglas; la página pública muestra la anticipación efectiva. La
consulta de seguimiento protegida por token informa las acciones disponibles,
sin exponer los valores de configuración del negocio.

La categoría no se puede modificar porque el contrato de actualización no la
incluye. No existe un endpoint de disponibilidad de slug: su unicidad se valida
al guardar; una página pública inexistente no demuestra que el slug esté libre.
El backend no exige requisitos adicionales específicos para publicar. La URL
compartida usa `/reservar/{slug}` para evitar colisiones con rutas de la aplicación.

### Gestión de servicios

Owner y Administrator pueden consultar `/app/:tenantId/services`, crear y
editar servicios y activar o desactivar su disponibilidad sin borrar historial.
El catálogo utiliza `GET /tenants/{id}/services` y recorre todas las páginas
para buscar por nombre localmente; para catálogos grandes esto puede ser costoso
y los cambios concurrentes pueden afectar la paginación. La edición consulta
`GET /tenants/{id}/services/{serviceId}`. Las mutaciones usan `POST` y `PUT`
en esas rutas y `PATCH /tenants/{id}/services/{serviceId}/status`. La API crea
servicios en CLP y controla los permisos y el contexto del negocio. Un fallo de
red durante una mutación puede dejar el resultado incierto: conviene revisar el
catálogo antes de repetirla.
El formulario muestra precios enteros con separadores de miles y los envía
como números. Si un servicio existente tiene un precio decimal, muestra el
importe anterior y solicita un precio entero nuevo antes de guardar.

### Gestión de profesionales

Owner y Administrator pueden consultar `/app/:tenantId/professionals`, invitar
profesionales y abrir la gestión individual en
`/app/:tenantId/professionals/:staffMemberId`, donde pueden asociar servicios y
configurar bloques semanales y excepciones. El filtro del listado se conserva en
el parámetro `q` de la URL al navegar y volver.
La navegación incluye `/app/:tenantId/availability`, que permite seleccionar un
profesional y abrir su disponibilidad. Dentro de Disponibilidad, el horario
semanal, las fechas especiales y las excepciones están separados.
Las excepciones tienen acceso directo en
`/app/:tenantId/professionals/:staffMemberId/availability/exceptions`: permiten
consultar por rango UTC y crear, editar o eliminar entradas. Cada consulta admite
un rango máximo de 366 días.
En `/app/:tenantId/professionals/:staffMemberId/availability/dates` se selecciona
una fecha en la zona horaria del negocio y se crea o reemplaza su horario base.
Sin bloques se cierra el horario base, aunque una excepción de disponibilidad
adicional puede abrirlo; los bloqueos siguen aplicándose. Al eliminar el horario
especial vuelve a regir el semanal. La API advierte sobre horas ambiguas y
reservas potencialmente afectadas después de guardar; devuelve hasta 50 reservas.
No existe una vista previa del impacto antes de guardar. La pantalla inicia con
la fecha del dispositivo en la zona del negocio y consulta una fecha a la vez.
El directorio y las excepciones recorren todas las páginas; el directorio consulta
además los servicios de cada profesional, lo que puede ser costoso para equipos
grandes. La API sigue validando los permisos y el negocio activo.

Las rutas, bajo `/tenants/{id}`, son `GET /professionals`, `GET` y `POST
/invitations`, `GET /services`, `GET /professionals/{staffId}/services`,
`GET /professionals/{staffId}` para validar el perfil dentro del negocio,
`PUT` y `DELETE /professionals/{staffId}/services/{serviceId}`, `GET` y `PUT
/professionals/{staffId}/availability/weekly`, y `GET`, `POST`, `PUT` y
`DELETE` en `/professionals/{staffId}/availability/exceptions` (las dos
últimas operaciones usan `/{exceptionId}`). Los horarios por fecha utilizan `GET`
y `PUT /professionals/{staffId}/availability/overrides` y `DELETE` con
`/{overrideId}`. La invitación solo confirma que el
correo se puso en cola, no su entrega. Un error de red durante una mutación
deja el resultado incierto: revisar los datos antes de reintentar.

Los bloques semanales se interpretan en la zona horaria del negocio; los
descansos se representan como espacios entre bloques. Los filtros y formularios
de excepciones usan UTC explícitamente. Los cambios pueden afectar reservas
existentes, pero no las cancelan ni modifican. Para bloqueos la API comunica la
cantidad de reservas potencialmente afectadas después de guardar.

#### Disponibilidad propia

Professional accede desde el menú a `/app/:tenantId/availability/me`, con
horarios semanales, excepciones, disponibilidad adicional y horarios por fecha.
La interfaz consulta `GET /tenants/{tenantId}/professionals/me`: el servidor
resuelve el perfil a partir de la sesión y la membership activa, sin aceptar un
identificador de perfil como identidad. Si el perfil no existe, la pantalla
informa el problema y permite reintentar; si está inactivo, se muestra en modo
de consulta. Las operaciones de disponibilidad usan el identificador devuelto y
el backend verifica nuevamente su pertenencia en cada solicitud. Las rutas
administrativas y el directorio permanecen reservados a Owner y Administrator.

Los cambios semanales no devuelven un listado de reservas afectadas; la interfaz
solo solicita revisarlas. Los bloqueos y horarios por fecha informan el impacto
después de guardar, no antes; se muestran hasta 50 reservas potencialmente afectadas.

### Página pública y reservas

`/:slug` y `/reservar/:slug` consultan `GET /public/tenants/{slug}` para mostrar
el perfil publicado, sin requerir sesión. El flujo obtiene los servicios y la
configuración de `GET /public/tenants/{slug}/booking-options`, consulta cada
fecha mediante `GET /public/tenants/{slug}/availability` y envía la solicitud
con `POST /public/businesses/{slug}/bookings`. El teléfono y las observaciones
son opcionales. La API asigna automáticamente al profesional elegible; no hay
un contrato público para elegir a una persona.
Las rutas existentes tienen prioridad sobre `/:slug`: por ejemplo, los slugs
`negocios` y `bookings` deben accederse mediante `/reservar/{slug}`. El backend
no reserva esos nombres al crear negocios.

El selector usa la fecha actual del dispositivo en la zona horaria del negocio y
el límite devuelto por la API; un reloj incorrecto puede afectar las fechas
mostradas. Se consulta una fecha a la vez y se muestran los instantes en la zona
del negocio, con su desplazamiento UTC. La disponibilidad se actualiza cada minuto
mientras se selecciona horario, al volver a la página y antes de enviar; la API
vuelve a comprobarla al crear la reserva, por lo que un horario
puede ocuparse entre ambas operaciones. Ante un conflicto de horario se actualiza
la lista. Las mutaciones usan el interceptor CSRF existente y no se reintentan
automáticamente. Un fallo de red o servidor durante la creación deja el resultado
incierto: se recomienda contactar al negocio antes de volver a solicitar.

La confirmación ofrece abrir el seguimiento en `/seguimiento/{bookingId}/{slug}`.
Al abrir el seguimiento desde la confirmación, el token pasa directamente por
memoria; al copiar un enlace seguro se incluye en el fragmento de la URL. La
página captura y elimina ese fragmento del historial, y usa el header
`X-Booking-Access-Token` solo con las rutas públicas de reservas de la API. No se
guarda en `localStorage` ni `sessionStorage`. Desde el seguimiento se pueden
consultar el estado y el historial de cambios, copiar un enlace seguro a demanda,
cancelar cuando las reglas del negocio lo permiten y solicitar otro horario.
El seguimiento oculta cada acción no disponible según `customerActions` y
reconsulta sus capacidades tras solicitar cambios, resolver propuestas o recibir
ciertos conflictos. La disponibilidad es una instantánea: el negocio o el paso
del tiempo pueden cambiarla, y cada mutación se valida nuevamente en la API.
El horario original sigue vigente hasta que el negocio aprueba el cambio. Los
tokens inválidos, expirados o revocados no revelan información de la reserva.
Los tokens solo permanecen en memoria mientras la pestaña está abierta; el
cliente puede copiar voluntariamente el enlace seguro para conservarlo. La API
encola el correo de seguimiento y otras notificaciones de reserva en Outbox;
su entrega depende del worker y de la configuración SMTP y no es inmediata ni
garantiza una sola entrega.

La agenda ofrece vistas diaria y semanal, navegación, filtros locales por fecha,
estado y profesional, detalle y solicitudes de cambio. Owner y Administrator
pueden aprobar, rechazar y cancelar reservas y resolver cambios solicitados por
clientes; los tres roles pueden completar o registrar inasistencias de reservas
confirmadas cuando la API lo permite. Las propuestas del negocio aparecen en
el historial, pero no se pueden crear desde esta pantalla.

Se consultan `GET /tenants/{id}/bookings`, `/professionals`, `/configuration` y
`/bookings/{bookingId}/change-requests`; las acciones usan `POST` sobre
`/bookings/{bookingId}/approve`, `/reject`, `/cancel`, `/complete`, `/no-show`
y `/change-requests/{changeId}/approve` o `/reject`. Todas las rutas indicadas
están bajo `/tenants/{id}`. Para un profesional con reservas se consulta
`/professionals/{staffMemberId}/availability/weekly` para obtener la zona
horaria. Sin reservas no existe un identificador de profesional en la sesión:
la pantalla indica que usa UTC; también lo indica si falla la consulta horaria.
La API solo permite filtrar el listado de reservas por estado, por lo que la
agenda recupera todas las páginas y filtra localmente, sin paginación visual.
Esto puede ser costoso y los cambios concurrentes durante la paginación pueden
afectar los resultados. Para escalar se necesitan filtros de fecha y profesional
en el backend, paginación consistente y acceso a zona horaria o identificador
profesional desde la sesión. No existe un listado global de cambios pendientes.

El dashboard consulta `GET /tenants/{id}/configuration`, `/professionals` y
`/bookings` (también con `status=Pending`), y recorre todas las páginas. Para
propietarios y administradores muestra por separado las solicitudes de cambio
del cliente en estado `Pending`: consulta las reservas pendientes y confirmadas
y sus `/bookings/{bookingId}/change-requests`, con hasta cinco consultas de
historial simultáneas. Si alguna consulta falla, muestra un error en lugar de un
contador parcial. Las reservas nuevas conservan su propio contador. El detalle
ofrece confirmaciones accesibles antes de aprobar o rechazar cambios y muestra
su vencimiento en la zona horaria del negocio. Los
propietarios y administradores pueden aprobar o rechazar reservas pendientes
con `POST /tenants/{id}/bookings/{bookingId}/approve` o `/reject`. La API
revalida el rol y el estado. Profesionales solo ven sus reservas asignadas y no
disponen de los endpoints de configuración ni del directorio de profesionales:
se muestra la fecha de las solicitudes en UTC y se omiten las métricas diarias.
No hay filtro de fecha ni resumen agregado de reservas en la API; recuperar
todo el historial puede resultar costoso y la paginación no garantiza una
instantánea consistente si los datos cambian durante la consulta. Tampoco hay
un listado global de solicitudes de cambio; por ello la sección debe recorrer
las reservas activas y sus historiales, lo que puede resultar costoso a gran
escala y no constituye una instantánea consistente. Es recomendable incorporar
consultas agregadas y filtradas por rango de fechas, y acceso seguro a la zona
horaria para profesionales, antes de escalar el volumen.

- `src/app/core/http`: credenciales y clasificación de errores para la API configurada.
- `src/app/core/auth`: sesión, guards y captura del enlace de confirmación.
- `src/app/core/businesses`: contratos HTTP y selección del negocio activo.
- `src/app/features/businesses`: listado de negocios y onboarding de creación.
- `src/app/features/auth`: formularios y estados de autenticación.
- `src/app/shared`: piezas visuales compartidas.
- `src/app/shared/loading`: spinner, etiqueta para botones y skeletons reutilizables,
  vinculados a estados locales de operaciones. Los indicadores gráficos se retrasan
  150 ms para evitar destellos en respuestas rápidas.
- `src/app/core/notifications` y `src/app/shared/notifications`: estado y
  presentación global de avisos fijos, con cierre manual y duración configurable.
  Los errores permanecen más tiempo; las advertencias sobre reservas afectadas
  requieren cierre manual. Las validaciones se mantienen junto al formulario.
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

El router utiliza View Transitions cuando el navegador las admite, con una
aparición CSS como alternativa. Las animaciones son breves y respetan la
preferencia de movimiento reducido; no intervienen en los guards ni en las
peticiones HTTP.

Al iniciar se consulta `/auth/me`: un `401` indica sesión anónima y un fallo
de conexión o servidor muestra una pantalla de recuperación, sin fingir que la
sesión expiró. La selección en `/negocios` se confirma con
`POST /tenants/{tenantId}/select`; la cookie de sesión conserva el contexto y
`/auth/me` lo recupera después de recargar. El guard compara el negocio solicitado
con las memberships devueltas por la API y el backend vuelve a validar cada
operación; el cliente no usa `localStorage` como fuente de autorización. El
fragmento del enlace de confirmación se captura antes de iniciar el router y se
elimina de la dirección sin persistir el token.

La creación envía una categoría estable, nombre, slug normalizado y zona horaria
IANA a `POST /tenants`. Los errores de slug duplicado conservan el formulario y
permiten corregirlo. La API persiste la categoría nullable para no asignar
valores arbitrarios a negocios existentes.

La API encola confirmaciones de correo, invitaciones, notificaciones de reservas
y cambios, y recordatorios mediante Outbox. Un worker las despacha por SMTP,
con reintentos y supresión de eventos obsoletos. En desarrollo puede utilizar
Mailpit; la configuración, requisitos de producción y limitaciones operativas se
detallan en el README de `mireo-api`. El correo no constituye confirmación de
entrega y puede duplicarse. No hay endpoint de recuperación de contraseña.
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

## Validación de extremo a extremo

El proyecto no tiene una suite E2E ni un comando `ng e2e` configurados. Para la
Fase 10.4 se ejercitaron los recorridos de disponibilidad con Playwright desde
un navegador, Angular y API reales, y una base PostgreSQL aislada con datos
temporales. No se simuló HTTP; esta ejecución interactiva no es una suite
versionada ni sustituye las pruebas unitarias.

Playwright es una opción para automatizar estos recorridos en el repositorio,
pero requeriría agregar y mantener `@playwright/test`, navegadores y fixtures
aislados para cuentas, reservas y limpieza. No se agregó esa dependencia para
la validación puntual. Nunca ejecutar fixtures destructivos contra datos de
producción o una base compartida con datos que deban conservarse.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
