import type { MailContext, Mailer, MailMessage } from '../../src/mail/mailer.js';

export type SentEmail = {
  message: MailMessage;
  context?: MailContext;
  mode: 'required' | 'background';
};

export const sentEmails: SentEmail[] = [];
export const mailFailures = { required: false };

export const testMailer: Mailer = {
  async sendMailRequired(message, context) {
    if (mailFailures.required) throw new Error('Simulated SMTP failure');
    sentEmails.push({ message, context, mode: 'required' });
    return `test-mail-${sentEmails.length}`;
  },
  sendMailBackground(message, context) {
    sentEmails.push({ message, context, mode: 'background' });
  },
};

export function resetTestMailbox() {
  sentEmails.length = 0;
  mailFailures.required = false;
}

export function latestOtpFor(email: string): string {
  const mail = [...sentEmails].reverse().find((entry) => entry.message.to === email);
  if (!mail) throw new Error(`No email was sent to ${email}`);
  const match = mail.message.text.match(/\b(\d{6})\b/);
  if (!match?.[1]) throw new Error(`No 6-digit OTP was found in the email to ${email}`);
  return match[1];
}
