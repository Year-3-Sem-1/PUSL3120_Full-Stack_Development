import nodemailer from 'nodemailer';
import type { AppConfig } from '../config/env.js';

export type SmtpConfig = AppConfig['smtp'];

/**
 * Gmail SMTP transport. When credentials are not configured (local development
 * or tests), nodemailer's JSON transport is used so the app can still run
 * without sending real mail.
 */
export function createTransporter(smtp: SmtpConfig) {
  if (!smtp.user || !smtp.pass) {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export type MailTransporter = ReturnType<typeof createTransporter>;
