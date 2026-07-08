# Sistema de Gestion de Citas

Aplicacion para gestionar agenda, clientes y estados de operacion con respaldo automatico entre API y almacenamiento local.

## Funcionalidades
- CRUD completo de citas
- Busqueda por texto y filtros por estado o fecha
- Indicadores de carga operativa (citas hoy, pendientes, completadas, clientes unicos)
- Grafico de distribucion por estado
- Autenticacion JWT con roles (admin y asesor)
- Modo local con persistencia en localStorage

## Stack
- Frontend: TypeScript, Tailwind CSS v4, Chart.js, Vite
- Backend: Node.js, Express, Helmet, express-rate-limit, Zod, JWT
- Persistencia: archivo JSON (backend) y localStorage (frontend)

## Ejecucion local

```bash
# Frontend (terminal 1)
npm install
npm run dev

# Backend (terminal 2)
cd backend
cp .env.example .env
# Editar .env con JWT_SECRET y credenciales
npm install
npm start
```

Abrir http://localhost:5173 en el navegador.

## Despliegue

### Frontend (Netlify)
Conectar el repositorio a Netlify. El archivo `netlify.toml` contiene la configuracion necesaria. Definir las variables de entorno `VITE_API_BASE_URL` en Netlify.

### Backend (Render, Railway o similar)
Desplegar la carpeta `backend` como servicio Node.js con las variables de entorno configuradas.

## API

| Metodo | Ruta | Autenticacion |
|--------|------|---------------|
| GET | /api/health | No |
| POST | /api/auth/login | No |
| GET | /api/auth/me | JWT |
| GET | /api/appointments | JWT |
| POST | /api/appointments | JWT |
| PUT | /api/appointments/:id | JWT |
| PATCH | /api/appointments/:id/status | JWT |
| DELETE | /api/appointments/:id | JWT (admin) |
