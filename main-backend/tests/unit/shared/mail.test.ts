import { createMailer, type MailMessage } from '../../../src/mail/mailer.js';
import { signupOtpEmail } from '../../../src/mail/templates/signup-otp.js';

const smtp = {
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  user: undefined,
  pass: undefined,
  from: 'Restora <no-reply@restora.lk>',
};

const message: MailMessage = {
  to: 'nimal@example.com',
  subject: 'Your Restora verification code',
  text: 'Your code is 012345',
  html: '<p>Your code is 012345</p>',
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('signup OTP email template', () => {
  it('includes the code, expiry, and an HTML-escaped first name', () => {
    const email = signupOtpEmail({
      name: '<script>alert(1)</script> Perera',
      otp: '012345',
      expiresInMinutes: 10,
    });

    expect(email.subject).toBe('Your Restora verification code');
    expect(email.text).toContain('012345');
    expect(email.text).toContain('expires in 10 minutes');
    expect(email.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('012345');
  });
});

describe('email dispatch modes', () => {
  it('awaits required email delivery and returns the message ID', async () => {
    let received: { from: string; to: string; signal: AbortSignal } | undefined;
    const mailer = createMailer(smtp, async (mail) => {
      received = mail;
      return { messageId: 'required-id' };
    });

    await expect(mailer.sendMailRequired(message, { type: 'signup-otp' })).resolves.toBe('required-id');
    expect(received).toMatchObject({
      from: smtp.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    expect(received?.signal).toBeInstanceOf(AbortSignal);
    expect(received?.signal.aborted).toBe(false);
  });

  it('propagates required email failures so the API can return an error', async () => {
    const mailer = createMailer(smtp, async () => {
      throw new Error('SMTP rejected the message');
    });

    await expect(mailer.sendMailRequired(message)).rejects.toThrow('SMTP rejected the message');
  });

  it('does not throw or block when background email fails synchronously or asynchronously', async () => {
    let attempts = 0;
    const syncFailure = createMailer(smtp, () => {
      attempts += 1;
      throw new Error('Synchronous transport failure');
    });
    expect(() => syncFailure.sendMailBackground(message, { type: 'booking-confirmed' })).not.toThrow();

    const asyncFailure = createMailer(smtp, async () => {
      attempts += 1;
      throw new Error('Asynchronous transport failure');
    });
    expect(() => asyncFailure.sendMailBackground(message, { type: 'booking-cancelled' })).not.toThrow();

    await tick();
    expect(attempts).toBe(2);
  });

  it('returns immediately while background delivery completes later', async () => {
    let resolveDelivery: ((value: { messageId: string }) => void) | undefined;
    let started = false;
    const mailer = createMailer(smtp, () => {
      started = true;
      return new Promise((resolve) => {
        resolveDelivery = resolve;
      });
    });

    expect(() => mailer.sendMailBackground(message, { type: 'receipt' })).not.toThrow();
    await tick();
    expect(started).toBe(true);
    resolveDelivery?.({ messageId: 'background-id' });
    await tick();
  });
});
