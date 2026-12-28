import { z } from 'zod';
import { SUPPORTED_LANGUAGES } from './i18n.js';

export const PASSWORD_MIN = 8;

export const emailSchema = z.email().max(254);
// argon2 hashes any length; the cap keeps a request from making it hash megabytes.
export const passwordSchema = z.string().min(PASSWORD_MIN).max(256);
const languageSchema = z.enum(SUPPORTED_LANGUAGES).default('en');
const mailTokenSchema = z.string().min(16).max(128);

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  language: languageSchema,
});

export const signInSchema = z.object({ email: emailSchema, password: z.string().max(256) });

export const verifyEmailSchema = z.object({ token: mailTokenSchema });

export const resendVerificationSchema = z.object({ language: languageSchema });

export const resetRequestSchema = z.object({ email: emailSchema, language: languageSchema });

export const resetPasswordSchema = z.object({ token: mailTokenSchema, password: passwordSchema });

// `current` is required, and checked, only when the account already has a password.
export const changePasswordSchema = z.object({
  current: z.string().max(256).optional(),
  password: passwordSchema,
});

export const changeEmailSchema = z.object({
  email: emailSchema,
  current: z.string().max(256).optional(),
  language: languageSchema,
});

const modelSchema = z.string().trim().min(1).max(200);

export const coachKeySchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .pipe(z.url({ protocol: /^https$/ })),
  key: z.string().trim().min(1).max(500),
  modelFast: modelSchema,
  modelDeep: modelSchema.optional().or(z.literal('').transform(() => undefined)),
});
export type CoachKeyInput = z.input<typeof coachKeySchema>;

// base64url of 32 bytes: a PKCE challenge or verifier, a state or a code.
const secretSchema = z.string().regex(/^[\w-]{43}$/);

/** What the desktop app puts in the link it opens in the browser. */
export const appConnectSchema = z.object({
  challenge: secretSchema,
  state: secretSchema,
  port: z.coerce.number().int().min(1024).max(65_535),
  name: z.string().trim().min(1).max(64),
});
export type AppConnectRequest = z.infer<typeof appConnectSchema>;

export const appTokenSchema = z.object({ code: secretSchema, verifier: secretSchema });
