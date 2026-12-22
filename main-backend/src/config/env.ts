import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const mongoUri = z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/);
const originSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
    } catch {
      return false;
    }
  }, 'Use a full origin such as https://admin.example.com'); // no need

// Empty values in .env (for example SMTP_USER=) are treated as unset.
const optionalEnvString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

const envBoolean = (defaultValue: boolean) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === '') return defaultValue ? 'true' : 'false';
      return typeof value === 'string' ? value.trim().toLowerCase() : value;
    },
    z.enum(['true', 'false']).transform((value) => value === 'true'),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: mongoUri,

  APP_ORIGIN: originSchema.optional(),
  APP_ORIGINS: z.string().trim().optional(),
  JWT_SECRET: z.string().regex(/^[a-f\d]{64}$/i),
  // Number of reverse-proxy hops to trust for request.ip and rate limiting.
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  AZURE_STORAGE_CONNECTION_STRING: z.string().trim().min(1).optional(),
  AZURE_CONTAINER_NAME: z.string().trim().min(1).max(63).default('images'),

  // Gmail SMTP. Use a Google app password for SMTP_PASS.
  SMTP_HOST: z.string().trim().min(1).default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: envBoolean(true),
  SMTP_USER: optionalEnvString,
  SMTP_PASS: optionalEnvString,
  SMTP_FROM: optionalEnvString,
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Missing or invalid settings: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  }
  const values = result.data;
  const configuredOrigins = [
    ...(values.APP_ORIGIN ? [values.APP_ORIGIN] : []),
    ...(values.APP_ORIGINS?.split(',') ?? []),
  ]
    .map((origin) => origin.trim())
    .filter(Boolean);
  const appOrigins = [...new Set(configuredOrigins)];
  if (appOrigins.length === 0) {
    throw new Error('Set APP_ORIGIN or APP_ORIGINS to the browser origin(s) of the frontends');
  }
  for (const origin of appOrigins) {
    if (!originSchema.safeParse(origin).success) throw new Error(`Invalid app origin: ${origin}`);
  }
  if (values.NODE_ENV === 'production' && appOrigins.some((origin) => !origin.startsWith('https://'))) {
    throw new Error('App origins must use HTTPS in production');
  }
  if (values.NODE_ENV === 'production' && (!values.SMTP_USER || !values.SMTP_PASS)) {
    throw new Error('Set SMTP_USER and SMTP_PASS for Gmail SMTP in production');
  }
  return {
    port: values.PORT,
    mongoUri: values.MONGODB_URI,
    appOrigin: appOrigins[0],
    appOrigins,
    jwtSecret: Buffer.from(values.JWT_SECRET, 'hex'),
    production: values.NODE_ENV === 'production',
    trustProxy: values.TRUST_PROXY,
    cookieSameSite: values.COOKIE_SAMESITE,
    azureStorageConnectionString: values.AZURE_STORAGE_CONNECTION_STRING,
    azureContainerName: values.AZURE_CONTAINER_NAME,
    smtp: {
      host: values.SMTP_HOST,
      port: values.SMTP_PORT,
      secure: values.SMTP_SECURE,
      user: values.SMTP_USER,
      pass: values.SMTP_PASS,
      // Gmail normally requires the From address to match the authenticated
      // account, so default to SMTP_USER unless SMTP_FROM is set explicitly.
      from: values.SMTP_FROM ?? (values.SMTP_USER ? `Restora <${values.SMTP_USER}>` : 'Restora <no-reply@restora.lk>'),
    },
  };
}

export type AppConfig = ReturnType<typeof loadConfig>;

export function readMongoUri() {
  const result = mongoUri.safeParse(process.env.MONGODB_URI);
  if (!result.success) throw new Error('Set MONGODB_URI to a MongoDB connection string');
  return result.data;
}
