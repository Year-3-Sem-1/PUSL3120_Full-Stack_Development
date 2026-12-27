import type { MailMessage } from '../mailer.js';

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

export interface SignupOtpEmailInput {
  name: string;
  otp: string;
  expiresInMinutes: number;
}

export function signupOtpEmail({
  name,
  otp,
  expiresInMinutes,
}: SignupOtpEmailInput): Pick<MailMessage, 'subject' | 'text' | 'html'> {
  const firstName = name.trim().split(/\s+/)[0] || 'there';
  const safeName = escapeHtml(firstName);
  const subject = 'Your Restora verification code';

  const text = [
    `Hi ${firstName},`,
    '',
    `Your Restora verification code is ${otp}.`,
    `This code expires in ${expiresInMinutes} minutes.`,
    '',
    'If you did not create a Restora account, you can ignore this email.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#f7f6fa;font-family:Arial,Helvetica,sans-serif;color:#211b45;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#ffffff;border:1px solid #e5e1f5;border-radius:24px;overflow:hidden;">
      <tr>
        <td style="padding:36px 32px 8px 32px;">
          <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#64748b;">Restora</p>
          <h1 style="margin:0;font-size:26px;line-height:1.25;color:#211b45;">Verify your email address</h1>
          <p style="margin:16px 0 0 0;font-size:15px;line-height:1.6;color:#64748b;">Hi ${safeName}, use the code below to activate your Restora customer account.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px 32px;">
          <div style="padding:20px;text-align:center;background-color:#e9e5f5;border-radius:16px;font-size:32px;font-weight:800;letter-spacing:8px;color:#211b45;">${escapeHtml(otp)}</div>
          <p style="margin:16px 0 0 0;font-size:14px;line-height:1.6;color:#64748b;">This code expires in ${expiresInMinutes} minutes. Do not share it with anyone.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:0 32px 32px 32px;">
          <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">If you did not create a Restora account, you can safely ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}
