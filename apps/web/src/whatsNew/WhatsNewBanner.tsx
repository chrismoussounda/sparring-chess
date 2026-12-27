import { APP_VERSION } from '@sparring/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UpdateSheet } from './UpdateSheet.js';
import { useDesktopUpdate } from './useDesktopUpdate.js';
import { useWhatsNew } from './useWhatsNew.js';
import { WhatsNewSheet } from './WhatsNewSheet.js';

/** Read by the pages that fill the window's height. */
const HEIGHT_VAR = '--news-h';

export function WhatsNewBanner() {
  const { t } = useTranslation();
  const { news, opensAlone, markSeen } = useWhatsNew();
  const { update } = useDesktopUpdate();
  const [open, setOpen] = useState(false);

  if (news.length > 0) {
    const close = () => {
      setOpen(false);
      markSeen();
    };
    if (open || opensAlone) return <WhatsNewSheet news={news} onClose={close} />;
    return (
      <Banner
        text={t('whatsNew.newVersion', { version: APP_VERSION })}
        onOpen={() => setOpen(true)}
      >
        <button
          type="button"
          aria-label={t('whatsNew.dismiss')}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-lg leading-none text-muted hover:text-ink"
          onClick={markSeen}
        >
          ×
        </button>
      </Banner>
    );
  }
  if (!update || update.onExit) return null;
  return (
    <>
      <Banner
        text={t('whatsNew.ready', { version: update.version })}
        onOpen={() => setOpen(true)}
      />
      {open && <UpdateSheet update={update} onClose={() => setOpen(false)} />}
    </>
  );
}

function Banner({
  text,
  onOpen,
  children,
}: {
  text: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    document.documentElement.style.setProperty(HEIGHT_VAR, '2.75rem');
    return () => void document.documentElement.style.removeProperty(HEIGHT_VAR);
  }, []);
  return (
    <section
      aria-label={t('whatsNew.title')}
      className="flex h-11 shrink-0 items-center gap-3 border-b border-line bg-soft px-4 text-sm text-soft-ink md:px-8"
    >
      <p role="status" className="min-w-0 truncate">
        {text}
      </p>
      <button
        type="button"
        className="ml-auto shrink-0 py-2 font-semibold underline underline-offset-4"
        onClick={onOpen}
      >
        {t('whatsNew.open')}
      </button>
      {children}
    </section>
  );
}
