const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { readAppointments, writeAppointments } = require('./store');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_TTL = '8h';
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 10);
const CREATE_DEV_USERS = String(process.env.CREATE_DEV_USERS || '').toLowerCase() === 'true';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5500,http://localhost:3000,http://localhost:4000').split(',');

const VALID_STATUSES = ['pendiente', 'confirmada', 'completada', 'cancelada'];
const VALID_ROLES = ['admin', 'asesor'];

const users = [];

const hashPassword = (password) => bcrypt.hashSync(password, BCRYPT_ROUNDS);

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is required. Set it in backend/.env or the environment.');
}

if (CREATE_DEV_USERS) {
  const adminPassword = process.env.ADMIN_PASSWORD;
  const asesorPassword = process.env.ASESOR_PASSWORD;

  if (!adminPassword || !asesorPassword) {
    console.warn('CREATE_DEV_USERS is enabled, but ADMIN_PASSWORD or ASESOR_PASSWORD is missing. Configure both variables to enable login in API mode.');
  } else {
    users.push(
      {
        id: 'u-admin-1',
        name: 'Administrador Demo',
        email: 'admin@sistemacitas.local',
        role: 'admin',
        passwordHash: hashPassword(adminPassword)
      },
      {
        id: 'u-asesor-1',
        name: 'Asesor Demo',
        email: 'asesor@sistemacitas.local',
        role: 'asesor',
        passwordHash: hashPassword(asesorPassword)
      }
    );
    console.info('Development users loaded from environment variables.');
  }
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'No autorizado.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      name: payload.name
    };
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Token invalido o expirado.' });
  }
}

function requireRole(roles) {
  return function roleGuard(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'No tienes permisos para esta accion.' });
    }
    next();
  };
}

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6).max(64)
});

const appointmentSchema = z.object({
  clientName: z.string().trim().min(3).max(80),
  clientPhone: z.string().trim().min(7).max(20),
  service: z.string().trim().min(3).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  status: z.enum(VALID_STATUSES),
  notes: z.string().trim().max(280).optional().default('')
});

const statusSchema = z.object({ status: z.enum(VALID_STATUSES) });

// Esquema para validar IDs en los parámetros de ruta
const idSchema = z.string().uuid();

function sortByDateTime(items) {
  return items.sort((a, b) => {
    const left = new Date(`${a.date}T${a.time}:00`).getTime();
    const right = new Date(`${b.date}T${b.time}:00`).getTime();
    return left - right;
  });
}

app.use(helmet());

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiadas peticiones. Intenta de nuevo mas tarde.' }
});
app.use(globalLimiter);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiados intentos de inicio de sesion. Intenta de nuevo en 15 minutos.' }
});

const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || ALLOWED_ORIGINS.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Origen no permitido por CORS.'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'sistema-citas-api',
    auth: users.length > 0,
    roles: VALID_ROLES
  });
});

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Credenciales invalidas.' });
  }

  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;
  const user = users.find((item) => item.email === email);

  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ message: 'Correo o contrasena incorrectos.' });
  }

  const token = signToken(user);
  res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.get('/api/appointments', requireAuth, async (req, res) => {
  try {
    const appointments = await readAppointments();
    res.json(sortByDateTime(appointments));
  } catch (error) {
    res.status(500).json({ message: 'No se pudo consultar la agenda.' });
  }
});

app.post('/api/appointments', requireAuth, async (req, res) => {
  try {
    const parsed = appointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: 'Datos invalidos.', issues: parsed.error.issues });
    }

    const appointments = await readAppointments();
    const newAppointment = {
      id: crypto.randomUUID(),
      ...parsed.data,
      createdAt: new Date().toISOString()
    };

    appointments.push(newAppointment);
    await writeAppointments(sortByDateTime(appointments));

    res.status(201).json(newAppointment);
  } catch (error) {
    res.status(500).json({ message: 'No se pudo crear la cita.' });
  }
});

app.put('/api/appointments/:id', requireAuth, async (req, res) => {
  try {
    const idResult = idSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ message: 'ID de cita invalido.' });
    }

    const parsed = appointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: 'Datos invalidos.', issues: parsed.error.issues });
    }

    const appointments = await readAppointments();
    const index = appointments.findIndex((item) => item.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }

    appointments[index] = {
      ...appointments[index],
      ...parsed.data
    };

    await writeAppointments(sortByDateTime(appointments));
    res.json(appointments[index]);
  } catch (error) {
    res.status(500).json({ message: 'No se pudo actualizar la cita.' });
  }
});

app.patch('/api/appointments/:id/status', requireAuth, async (req, res) => {
  try {
    const idResult = idSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ message: 'ID de cita invalido.' });
    }

    const parsed = statusSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ message: 'Estado invalido.' });
    }

    const appointments = await readAppointments();
    const index = appointments.findIndex((item) => item.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }

    appointments[index].status = parsed.data.status;
    await writeAppointments(sortByDateTime(appointments));

    res.json(appointments[index]);
  } catch (error) {
    res.status(500).json({ message: 'No se pudo cambiar el estado.' });
  }
});

app.delete('/api/appointments/:id', requireAuth, requireRole(['admin']), async (req, res) => {
  try {
    const idResult = idSchema.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ message: 'ID de cita invalido.' });
    }

    const appointments = await readAppointments();
    const next = appointments.filter((item) => item.id !== req.params.id);

    if (next.length === appointments.length) {
      return res.status(404).json({ message: 'Cita no encontrada.' });
    }

    await writeAppointments(next);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ message: 'No se pudo eliminar la cita.' });
  }
});

app.listen(PORT, () => {
  console.log(`API activa en http://localhost:${PORT}`);
});
