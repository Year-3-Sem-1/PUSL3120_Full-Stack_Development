import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const mongoUri = z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/);
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: mongoUri,
  APP_ORIGIN: z.url().refine((value) => /^https?:$/.test(new URL(value).protocol) && new URL(value).origin === value),
  JWT_SECRET: z.string().regex(/^[a-f\d]{64}$/i),
});


export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Missing or invalid settings: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  const values = result.data;
  if (values.NODE_ENV === 'production' && !values.APP_ORIGIN.startsWith('https://')) {
    throw new Error('APP_ORIGIN must use HTTPS in production');
  }
  return {
    port: values.PORT,
    mongoUri: values.MONGODB_URI,
    appOrigin: values.APP_ORIGIN,
    jwtSecret: Buffer.from(values.JWT_SECRET, 'hex'),
    production: values.NODE_ENV === 'production',
  };
}

export type AppConfig = ReturnType<typeof loadConfig>;

export function readMongoUri() {
  const result = mongoUri.safeParse(process.env.MONGODB_URI);
  if (!result.success) throw new Error('Set MONGODB_URI to a MongoDB connection string');
  return result.data;
}
