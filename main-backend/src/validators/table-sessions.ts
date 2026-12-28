import { credentials } from './auth.js';

export const checkInSchema = credentials.pick({ password: true });
