import type { FastifyReply, FastifyRequest } from 'fastify';

export type PageLanguage = 'en' | 'fr';

export const pageLanguage = (request: FastifyRequest): PageLanguage =>
  request.headers['accept-language']?.startsWith('fr') ? 'fr' : 'en';

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What the system browser shows once a sign-in started in the desktop app has come back. */
export const sendPage = (reply: FastifyReply, lang: PageLanguage, text: string) =>
  reply
    .type('text/html')
    .send(
      `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Sparring</title>` +
        `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">` +
        `<p>${escape(text)}</p></body></html>`,
    );
