import { isVisionGame, VISION_GAME_IDS, type VisionGameId } from '@sparring/shared';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../../components/ActionBar.js';
import { BAR_ICONS } from '../../components/barIcons.js';
import { Board } from '../../components/board/Board.js';
import { BoardLayout, BoardScreen } from '../../components/BoardLayout.js';
import { button, card, heading, primaryButton } from '../../components/ui.js';
import { useMoveSound } from '../../hooks/useMoveSound.js';
import { useSan } from '../../i18n/useSan.js';
import { visionBoard } from '../../vision/board.js';
import { visionChoices, visionFeedback, visionPrompt, visionTitle } from '../../vision/messages.js';
import type { VisionPick, VisionRun } from '../../vision/run.js';
import { useVision } from '../../vision/useVision.js';
import { useVisionGame } from '../../vision/useVisionGame.js';
import { VisionLog } from './VisionLog.js';

export function VisionGamePage() {
  const { t } = useTranslation();
  const { game } = useParams({ from: '/learn/vision/$game' });
  const { handle } = useVision();
  const notice = !isVisionGame(game) ? t('vision.notFound') : !handle ? t('vision.noPlayer') : null;
  if (notice || !isVisionGame(game)) {
    return (
      <BoardScreen title={t('vision.title')}>
        <p className="text-sm text-muted">{notice}</p>
        <Link to={handle ? '/learn/vision' : '/'} className={`${button} self-start`}>
          {handle ? t('vision.back') : t('learn.home')}
        </Link>
      </BoardScreen>
    );
  }
  return <VisionGame key={game} game={game} />;
}

function Choices({
  run,
  onChoose,
  className = '',
}: {
  run: VisionRun | null;
  onChoose: (pick: VisionPick) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const options = visionChoices(t, run, san);
  if (options.length === 0) return null;
  const columns = run?.round.kind === 'write' ? 'grid-cols-2' : 'grid-cols-4';
  return (
    <div className={`grid ${columns} gap-2 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`${button} ${options.length === 2 ? 'col-span-2' : ''}`}
          onClick={() => onChoose({ kind: 'choice', value: o.value })}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function VisionGame({ game }: { game: VisionGameId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { view } = useVision();
  const play = useVisionGame(game);
  const san = useSan();
  const { run, playing, over, left, limit, result } = play;
  const board = visionBoard(run, playing);
  useMoveSound(board.fen);
  const title = visionTitle(t, game);
  const best = result?.best ?? view?.games.find((g) => g.game === game)?.best ?? null;
  const seconds = Math.ceil(left / 1000);
  const prompt = playing && run ? visionPrompt(t, run, san) : null;
  const feedback = playing && run?.last ? visionFeedback(t, run.last, san) : null;
  const tone = run?.last?.right ? 'text-accent' : 'text-danger';
  const square = run?.round.kind === 'colour' ? run.round.square : null;
  const toGames = () => void navigate({ to: '/learn/vision' });
  const next = VISION_GAME_IDS[(VISION_GAME_IDS.indexOf(game) + 1) % VISION_GAME_IDS.length]!;
  const toNext = () => void navigate({ to: '/learn/vision/$game', params: { game: next } });

  const status = (
    <p className="shrink-0 text-sm font-semibold tabular-nums">
      {t('vision.score', { score: run?.score ?? 0 })} · {t('vision.timeLeft', { seconds })}
    </p>
  );

  return (
    <BoardLayout
      title={t('vision.title')}
      barLabel={title}
      board={
        <>
          <div aria-hidden className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-line/60">
            <div className="h-full bg-accent" style={{ width: `${(left / limit) * 100}%` }} />
          </div>
          {/* On phones the board slot is a square: leave room for the timer bar above. */}
          <div className="mx-auto w-[calc(100%-0.75rem)] md:w-full">
            {game === 'square-colour' ? (
              <div className="flex aspect-square w-full items-center justify-center rounded-2xl border border-line bg-surface">
                <span className="text-7xl font-semibold tracking-tight md:text-8xl">
                  {square ?? '?'}
                </span>
              </div>
            ) : (
              <Board
                fen={board.fen}
                orientation={board.orientation}
                turn={board.turn}
                movable={board.movable}
                dests={board.dests}
                check={board.check}
                shapes={board.shapes}
                onMove={(from, to) => play.choose({ kind: 'move', from, to })}
                onSelect={(at) => play.choose({ kind: 'square', square: at })}
              />
            )}
          </div>
        </>
      }
      strip={
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold" aria-live="polite">
              {prompt ?? (over ? t('vision.over') : t(`vision.games.${game}.text`))}
            </p>
            {playing && status}
          </div>
          {feedback && <p className={`text-xs font-semibold ${tone}`}>{feedback}</p>}
          {playing && <Choices run={run} onChoose={play.choose} />}
        </div>
      }
      bar={
        <>
          <BarButton icon={BAR_ICONS.back} label={t('vision.back')} onClick={toGames} />
          {!playing && (
            <BarButton
              icon={over ? BAR_ICONS.rematch : BAR_ICONS.next}
              tone="primary"
              label={over ? t('vision.again') : t('vision.start')}
              onClick={play.start}
            />
          )}
          {over && <BarButton icon={BAR_ICONS.next} label={t('vision.next')} onClick={toNext} />}
        </>
      }
    >
      <section className={card} aria-labelledby="vision-title">
        <div className="flex flex-col">
          <h2 id="vision-title" className={`${heading} text-lg`}>
            {title}
          </h2>
          <p className="text-xs font-semibold text-muted">
            {t('vision.seconds', { seconds: limit / 1000 })}
            {best !== null && ` · ${t('vision.best', { score: best })}`}
          </p>
        </div>
        {playing ? (
          <div className="hidden flex-col gap-3 md:flex">
            {status}
            <p className="font-semibold" aria-live="polite">
              {prompt}
            </p>
            {feedback && <p className={`text-sm font-semibold ${tone}`}>{feedback}</p>}
            <Choices run={run} onChoose={play.choose} className="max-w-sm" />
          </div>
        ) : over ? (
          <div className="flex flex-col gap-1" aria-live="polite">
            <p className={`${heading} hidden text-lg md:block`}>{t('vision.over')}</p>
            <p className="text-sm">{t('vision.final', { count: run?.score ?? 0 })}</p>
            {result?.newBest ? (
              <p className="text-sm font-semibold text-accent">{t('vision.newBest')}</p>
            ) : (
              result && <p className="text-sm text-muted">{t('vision.bestWas', { score: best })}</p>
            )}
            {result?.queued && <p className="text-sm text-muted">{t('vision.queued')}</p>}
            {play.saving && <p className="text-sm text-muted">{t('vision.saving')}</p>}
            {play.saveFailed && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-danger">
                  {t('vision.saveFailed')}
                </p>
                <button type="button" className={button} onClick={play.retrySave}>
                  {t('vision.retry')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="hidden text-sm md:block">{t(`vision.games.${game}.text`)}</p>
        )}
        <div className="hidden flex-wrap gap-2 md:flex">
          {!playing && (
            <button type="button" className={primaryButton} onClick={play.start}>
              {over ? t('vision.again') : t('vision.start')}
            </button>
          )}
          {over && (
            <button type="button" className={button} onClick={toNext}>
              {t('vision.next')}
            </button>
          )}
          <button type="button" className={button} onClick={toGames}>
            {t('vision.back')}
          </button>
        </div>
      </section>
      <VisionLog log={run?.log ?? []} />
    </BoardLayout>
  );
}
