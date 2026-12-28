import { parseProgramId, type CampGameStage } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { LoadError } from '../components/LoadError.js';
import { button, primaryButton } from '../components/ui.js';
import { mediumDate } from '../i18n/dates.js';
import { Camp } from './Camp.js';
import { BackToCamp, StageScreen } from './StageScreen.js';
import { useProgramGame } from './useProgramGame.js';
import { useStageProgress } from './usePrograms.js';

export function ProgramGame({ id, stage }: { id: string; stage: CampGameStage }) {
  const { t, i18n } = useTranslation();
  const play = useProgramGame(id, stage);
  const progress = useStageProgress(id, stage);
  const { game, from, result } = play;
  const title = t(`camp.program.game.${stage}Title`);

  if (play.loading || !game || !from) {
    return (
      <StageScreen
        title={title}
        loading={play.loading ? t('camp.program.game.loading') : null}
        failed={play.loadFailed ? t('camp.program.game.loadFailed') : null}
        empty={t('camp.program.game.none')}
        onRetry={play.reload}
      />
    );
  }

  const finishing = stage === 'finish';
  return (
    <Camp
      key={from.round}
      title={title}
      setup={{
        color: game.color,
        opening: finishing ? null : parseProgramId(id)!.opening,
        elo: game.elo,
        personality: 'human',
      }}
      game={{ start: from.place, help: game.help, ended: !play.idle, onTurn: play.onTurn }}
    >
      <p className="text-sm">
        {progress && (
          <span className="font-semibold">
            {t('camp.program.progress', { done: progress.done, total: progress.total })}
            {' · '}
          </span>
        )}
        {game.from
          ? t('camp.program.game.finish', {
              white: game.from.white,
              black: game.from.black,
              date: mediumDate(game.from.playedAt, i18n.language),
            })
          : t(`camp.program.game.help.${game.help}`)}
      </p>
      {play.canResign && (
        <button type="button" className={`${button} self-start`} onClick={play.resign}>
          {t('camp.program.game.resign')}
        </button>
      )}
      {play.saving && (
        <p role="status" className="text-sm text-muted">
          {t('camp.program.game.saving')}
        </p>
      )}
      {play.saveFailed && (
        <LoadError text={t('camp.program.game.saveFailed')} onRetry={play.saveAgain} />
      )}
      {result && (
        <>
          <p role="status" className="text-sm font-medium">
            {t(
              !finishing
                ? 'camp.program.game.counted'
                : result.success
                  ? 'camp.program.game.won'
                  : 'camp.program.game.notWon',
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {!result.success && (
              <button type="button" className={primaryButton} onClick={play.again}>
                {t('camp.program.game.again')}
              </button>
            )}
            <button
              type="button"
              className={result.success && progress?.state !== 'done' ? primaryButton : button}
              onClick={play.next}
            >
              {t(finishing ? 'camp.program.game.nextWin' : 'camp.program.game.nextGame')}
            </button>
            <BackToCamp className={progress?.state === 'done' ? primaryButton : button} />
          </div>
        </>
      )}
    </Camp>
  );
}
