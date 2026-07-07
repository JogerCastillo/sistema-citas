# Sistema de Gestion de Citas

Aplicacion para gestionar agenda, clientes y estados de operacion. Esta pensada para portafolio, pero conserva una estructura util para un escenario real.

## Lo esencial
- Registro, edicion, eliminacion y cambio de estado de citas.
- Busqueda por texto y filtros por estado o fecha.
- Indicadores rapidos para entender la carga operativa.
- Autenticacion JWT con roles.
- Fallback local con `localStorage` si la API no esta disponible.

## Stack
- Frontend: HTML, CSS y JavaScript.
- Backend: Node.js, Express, Zod y JSON Web Token.
- Persistencia: archivo JSON en `backend/data/appointments.json`.

## Ejecucion local
1. Ir a la carpeta `backend`.
2. Copiar `backend/.env.example` a `backend/.env`.
3. Definir `JWT_SECRET`, `CREATE_DEV_USERS=true`, `ADMIN_PASSWORD` y `ASESOR_PASSWORD`.
4. Instalar dependencias con `npm install`.
5. Iniciar la API con `npm start`.
6. Abrir `index.html` en el navegador.

## Roles
- `admin`: acceso completo, incluido eliminar.
- `asesor`: puede crear, editar y cambiar estado.

## Endpoints
- `GET /api/health`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/appointments`
- `POST /api/appointments`
- `PUT /api/appointments/:id`
- `PATCH /api/appointments/:id/status`
- `DELETE /api/appointments/:id`
