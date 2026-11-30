import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button } from './ui.js';

export function PgnButtons({ pgn, disabled }: { pgn: () => string; disabled: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(pgn());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn' }));
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: 'sparring.pgn',
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <button type="button" className={button} onClick={() => void copy()} disabled={disabled}>
        {copied ? t('play.copied') : t('play.copyPgn')}
      </button>
      <button type="button" className={button} onClick={download} disabled={disabled}>
        {t('play.downloadPgn')}
      </button>
    </>
  );
}
