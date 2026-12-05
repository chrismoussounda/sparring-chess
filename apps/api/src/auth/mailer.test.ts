import { describe, expect, it, vi } from 'vitest';
import { accountMail, logMailer } from './mailer.js';

describe('accountMail', () => {
  it('links to the web page that takes the token, in the reader’s language', () => {
    const en = accountMail('verify', 'en', 'https://sparring.app', 'a+b');
    expect(en.subject).toBe('Confirm your Sparring email');
    expect(en.text).toContain('https://sparring.app/account/verify?token=a%2Bb');
    const fr = accountMail('reset', 'fr', 'https://sparring.app', 'tok');
    expect(fr.subject).toBe('Réinitialisez votre mot de passe Sparring');
    expect(fr.text).toContain('https://sparring.app/account/reset?token=tok');
    expect(fr.text).toContain('une heure');
  });
});

describe('logMailer', () => {
  it('writes the mail to the log when there is no SMTP server', async () => {
    const info = vi.fn();
    const mail = { to: 'ann@example.com', subject: 's', text: 't' };
    await logMailer({ info })(mail);
    expect(info).toHaveBeenCalledWith({ mail }, 'mail not sent: no SMTP_URL');
  });
});
