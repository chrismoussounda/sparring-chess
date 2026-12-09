import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from './Logo.js';
import { card } from './ui.js';
import { UsernameForm } from './UsernameForm.js';

/** What a page shows when it has nothing else, in the middle of the space left. */
export function EmptyState({ text, children }: { text: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex grow flex-col items-center justify-center pb-[10vh]">
      <section className={`${card} w-full max-w-md items-center gap-4 p-6 text-center`}>
        <Logo className="size-12" />
        <p className="text-balance">{text}</p>
        {children}
      </section>
    </div>
  );
}

/** For a page about the player's own games, when this device has no player yet. */
export function NeedsPlayer({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <EmptyState text={text}>
      <div className="w-full text-left">
        <UsernameForm />
      </div>
      <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        <Link to="/account" className="text-accent underline underline-offset-4">
          {t('account.signIn')}
        </Link>
        <Link to="/" className="text-accent underline underline-offset-4">
          {t('onboarding.newHere')}
        </Link>
      </p>
    </EmptyState>
  );
}
