import cors from 'cors';
import rateLimit from 'express-rate-limit';

const fallbackOrigins = [
  'https://company.digoltech.com',
  'http://localhost:5173',
  'http://localhost:5174',
];

const parseOriginsFromEnv = () => {
  const envValue = process.env.CORS_ORIGINS || process.env.CORS_ORIGIN;
  if (!envValue) {
    return fallbackOrigins;
  }

  const origins = envValue
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length ? origins : fallbackOrigins;
};

const isOriginAllowed = (origin) => {
  const allowedOrigins = parseOriginsFromEnv();
  return allowedOrigins.includes(origin);
};

export const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || isOriginAllowed(origin)) {
      return callback(null, true);
    }

    return callback(new Error('CORS policy violation'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
  credentials: true,
  optionsSuccessStatus: 204,
  maxAge: 60 * 60,
  preflightContinue: false,
};

export const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.GLOBAL_API_IP_LIMIT) || 3000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later.' },
});

export const authenticatedReadLimiter = rateLimit({
  windowMs: 60000,
  limit: Number(process.env.AUTHENTICATED_READ_LIMIT) || 240,
  keyGenerator: (req) => `${req.user.role}:${req.user._id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many read requests. Wait one minute and retry.' },
});
export const authenticatedWriteLimiter = rateLimit({
  windowMs: 60000,
  limit: Number(process.env.AUTHENTICATED_WRITE_LIMIT) || 60,
  keyGenerator: (req) => `${req.user.role}:${req.user._id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many changes. Wait one minute and retry.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts, please try again later.' },
});

export const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts for this endpoint, please try again later.' },
});

export const corsMiddleware = cors(corsOptions);
