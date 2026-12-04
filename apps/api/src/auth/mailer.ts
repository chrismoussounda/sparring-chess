import type { Language } from '@sparring/shared';
import type { FastifyBaseLogger } from 'fastify';
import { createTransport } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export type Mailer = (mail: Mail) => Promise<void>;

export function smtpMailer(url: string, from: string): Mailer {
  const transport = createTransport(url);
  return async (mail) => {
    await transport.sendMail({ from, ...mail });
  };
}

/** Without SMTP_URL (development) the mail goes to the log, link included. */
export function logMailer(log: Pick<FastifyBaseLogger, 'info'>): Mailer {
  return async (mail) => {
    log.info({ mail }, 'mail not sent: no SMTP_URL');
  };
}

export type MailKind = 'verify' | 'reset';

const texts: Record<Language, Record<MailKind, (link: string) => Omit<Mail, 'to'>>> = {
  en: {
    verify: (link) => ({
      subject: 'Confirm your Sparring email',
      text: `Welcome to Sparring!\n\nOpen this link to confirm your email address:\n${link}\n\nThe link works for 24 hours. If you did not create an account, ignore this message.`,
    }),
    reset: (link) => ({
      subject: 'Reset your Sparring password',
      text: `Open this link to choose a new password:\n${link}\n\nThe link works for one hour. If you did not ask for it, ignore this message: your password stays the same.`,
    }),
  },
  fr: {
    verify: (link) => ({
      subject: 'Confirmez votre adresse sur Sparring',
      text: `Bienvenue sur Sparring !\n\nOuvrez ce lien pour confirmer votre adresse e-mail :\n${link}\n\nLe lien reste valable 24 heures. Si vous n'avez pas créé de compte, ignorez ce message.`,
    }),
    reset: (link) => ({
      subject: 'Réinitialisez votre mot de passe Sparring',
      text: `Ouvrez ce lien pour choisir un nouveau mot de passe :\n${link}\n\nLe lien reste valable une heure. Si vous ne l'avez pas demandé, ignorez ce message : votre mot de passe ne change pas.`,
    }),
  },
};

export const MAIL_PATHS: Record<MailKind, string> = {
  verify: '/account/verify',
  reset: '/account/reset',
};

export function accountMail(
  kind: MailKind,
  language: Language,
  webOrigin: string,
  token: string,
): Omit<Mail, 'to'> {
  const link = `${webOrigin}${MAIL_PATHS[kind]}?token=${encodeURIComponent(token)}`;
  return texts[language][kind](link);
}
