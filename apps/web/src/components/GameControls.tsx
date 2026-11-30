import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Game } from '../game/useGame.js';

interface Props {
  game: Game;
  onFlip: () => void;
  onNavigate: (ply: number) => void;
}

const button =
  'rounded-md border border-stone-300 px-3 py-2 text-sm hover:bg-stone-200 disabled:opacity-40 dark:border-stone-700 dark:hover:bg-stone-800';

export function GameControls({ game, onFlip, onNavigate }: Props) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const last = game.moves.length;

  const pgn = () =>
    game.pgn({
      Event: 'Sparring',
      Site: window.location.origin,
      Date: new Date().toISOString().slice(0, 10).replaceAll('-', '.'),
    });

  const copyPgn = async () => {
    await navigator.clipboard.writeText(pgn());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const downloadPgn = () => {
    const url = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn' }));
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: 'sparring.pgn',
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('play.navigation')}>
        <button
          type="button"
          className={button}
          onClick={() => onNavigate(0)}
          disabled={game.ply === 0}
          aria-label={t('play.first')}
        >
          ⏮
        </button>
        <button
          type="button"
          className={button}
          onClick={() => onNavigate(game.ply - 1)}
          disabled={game.ply === 0}
          aria-label={t('play.previous')}
        >
          ◀
        </button>
        <button
          type="button"
          className={button}
          onClick={() => onNavigate(game.ply + 1)}
          disabled={game.ply === last}
          aria-label={t('play.next')}
        >
          ▶
        </button>
        <button
          type="button"
          className={button}
          onClick={() => onNavigate(last)}
          disabled={game.ply === last}
          aria-label={t('play.last')}
        >
          ⏭
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className={button}
          onClick={() => game.dispatch({ type: 'takeback' })}
          disabled={last === 0}
        >
          {t('play.takeback')}
        </button>
        <button type="button" className={button} onClick={onFlip}>
          {t('play.flip')}
        </button>
        <button
          type="button"
          className={button}
          onClick={() => void copyPgn()}
          disabled={last === 0}
        >
          {copied ? t('play.copied') : t('play.copyPgn')}
        </button>
        <button type="button" className={button} onClick={downloadPgn} disabled={last === 0}>
          {t('play.downloadPgn')}
        </button>
        <button
          type="button"
          className={`${button} col-span-2`}
          onClick={() => game.dispatch({ type: 'reset' })}
        >
          {t('play.newGame')}
        </button>
      </div>
    </div>
  );
}
