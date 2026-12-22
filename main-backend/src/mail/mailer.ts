import { logger } from '../utils/logger.js';
import { createTransporter, type SmtpConfig } from './transporter.js';

const requiredTimeoutMs = 10_000;
const backgroundTimeoutMs = 15_000;

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type MailContext = Record<string, unknown>;

type OutgoingMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  signal: AbortSignal;
};

type DeliverMail = (mail: OutgoingMail) => Promise<{ messageId?: string }>;

export interface Mailer {
  /** Critical/user-waiting email (OTP, verification, password reset). Throws if SMTP fails. */
  sendMailRequired(message: MailMessage, context?: MailContext): Promise<string>;
  /** Post-action notification (booking confirmed, cancelled, receipt). Never blocks or throws. */
  sendMailBackground(message: MailMessage, context?: MailContext): void;
}

export function createMailer(smtp: SmtpConfig, deliver?: DeliverMail): Mailer {
  const transporter = deliver ? null : createTransporter(smtp);
  const send: DeliverMail =
    deliver ??
    ((mail) => {
      if (!transporter) throw new Error('Mail transporter is not configured');
      return transporter.sendMail(mail);
    });
  const previewMode = !smtp.user || !smtp.pass;

  const logPreview = (message: MailMessage, context?: MailContext) => {
    if (!previewMode) return;
    logger.warn(
      { to: message.to, subject: message.subject, text: message.text, ...context },
      'SMTP credentials are not configured; email captured by the JSON transport',
    );
  };

  return {
    async sendMailRequired(message, context) {
      try {
        const info = await send({
          from: smtp.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
          signal: AbortSignal.timeout(requiredTimeoutMs),
        });
        const messageId = info.messageId ?? '';
        logPreview(message, context);
        logger.info({ messageId, to: message.to, subject: message.subject, ...context }, 'Email sent');
        return messageId;
      } catch (error) {
        logger.error({ err: error, to: message.to, subject: message.subject, ...context }, 'Required email failed');
        throw error;
      }
    },

    sendMailBackground(message, context) {
      // Defer the send to a promise chain so a synchronous transport error still
      // becomes a logged rejection and never reaches the caller's request path.
      void Promise.resolve()
        .then(() =>
          send({
            from: smtp.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
            html: message.html,
            signal: AbortSignal.timeout(backgroundTimeoutMs),
          }),
        )
        .then((info) => {
          const messageId = info.messageId ?? '';
          logPreview(message, context);
          logger.info({ messageId, to: message.to, subject: message.subject, ...context }, 'Background email sent');
        })
        .catch((error) => {
          logger.error({ err: error, to: message.to, subject: message.subject, ...context }, 'Background email failed');
        });
    },
  };
}
