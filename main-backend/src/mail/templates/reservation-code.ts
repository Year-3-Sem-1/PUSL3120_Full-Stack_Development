import type { MailMessage } from '../mailer.js';
import { escapeHtml } from './signup-otp.js';

type ReservationCodeEmailInput = {
  name: string;
  code: string;
  startsAt: Date;
  partySize: number;
  timezone: string;
  expiresInMinutes: number;
};

export function reservationCodeEmail(input: ReservationCodeEmailInput): Pick<MailMessage, 'subject' | 'text' | 'html'> {
  const firstName = input.name.trim().split(/\s+/)[0] || 'there';
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone: input.timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(input.startsAt);
  const guests = input.partySize === 1 ? '1 guest' : `${input.partySize} guests`;
  const minutes = input.expiresInMinutes === 1 ? '1 minute' : `${input.expiresInMinutes} minutes`;

  const greeting = `Hi ${firstName},`;
  const booking = `We are holding a table for ${guests} on ${when}.`;
  const expiry = `Enter this code within ${minutes} to confirm your booking. Do not share it with anyone.`;
  const ignore = 'If you did not make this booking, you can ignore this email and the table will be released.';

  return {
    subject: 'Confirm your Restora booking',
    text: [greeting, '', booking, `Your booking code is ${input.code}.`, expiry, '', ignore].join('\n'),
    html: `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#f7f6fa;font-family:Arial,Helvetica,sans-serif;color:#64748b;font-size:15px;line-height:1.6;">
    <div style="max-width:456px;margin:0 auto;padding:32px;background-color:#ffffff;border:1px solid #e5e1f5;border-radius:24px;">
      <h1 style="margin:0;font-size:26px;color:#211b45;">Confirm your booking</h1>
      <p>${escapeHtml(greeting)}<br>${escapeHtml(booking)}</p>
      <p style="padding:20px;text-align:center;background-color:#e9e5f5;border-radius:16px;font-size:32px;font-weight:800;letter-spacing:8px;color:#211b45;">${escapeHtml(input.code)}</p>
      <p>${escapeHtml(expiry)}</p>
      <p style="font-size:13px;">${escapeHtml(ignore)}</p>
    </div>
  </body>
</html>`,
  };
}
