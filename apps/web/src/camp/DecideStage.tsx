import { START_FEN, parseProgramId, replay, sideOf } from '@sparring/shared';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BarButton } from '../components/ActionBar.js';
import { BAR_ICONS } from '../components/barIcons.js';
import { Board } from '../components/board/Board.js';
import { BoardLayout } from '../components/BoardLayout.js';
import { button, chip, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { BackToCamp, StageScreen } from './StageScreen.js';
import { useDecision } from './useDecision.js';
import { useStageProgress } from './usePrograms.js';

/** Positions just past the lines: read the opponent's move, then choose between a few answers. */
export function DecideStage({ id }: { id: string }) {
  const { t } = useTranslation();
  const san = useSan();
  const navigate = useNavigate();
  const decision = useDecision(id);
  const progress = useStageProgress(id, 'decide');
  const { question, answer, chosen } = decision;
  const title = t('camp.program.decide.title');
  const { color } = parseProgramId(id)!;
  const shown = answer && chosen ? chosen : null;
  const { chess, moves } = useMemo(
    () => replay(START_FEN, [...(question?.moves ?? []), ...(shown ? [shown] : [])]),
    [question, shown],
  );

  if (!question) {
    return (
      <StageScreen
        title={title}
        loading={decision.loading ? t('camp.program.decide.loading') : null}
        failed={decision.loadFailed ? t('camp.program.decide.loadFailed') : null}
        empty={t('camp.program.decide.none')}
        onRetry={decision.reload}
      />
    );
  }

  const last = moves.at(-1)!;
  const asked = moves[question.moves.length - 1]!;
  const dests = new Map<string, string[]>();
  if (!answer) {
    for (const { uci } of question.options) {
      const from = uci.slice(0, 2);
      dests.set(from, [...(dests.get(from) ?? []), uci.slice(2, 4)]);
    }
  }
  const byBoard = (from: string, to: string) => {
    const option = question.options.find(({ uci }) => uci.startsWith(from + to));
    if (option) decision.choose(option.uci);
  };
  const finished = progress?.state === 'done';

  return (
    <BoardLayout
      title={title}
      barLabel={title}
      bar={
        <>
          <BarButton
            icon={BAR_ICONS.back}
            label={t('drill.program.bar')}
            onClick={() => void navigate({ to: '/camp', search: {} })}
          />
          <BarButton
            icon={BAR_ICONS.hint}
            label={t('hints.button')}
            onClick={decision.hint}
            disabled={decision.hinted || !!answer}
          />
        </>
      }
      board={
        <Board
          fen={chess.fen()}
          orientation={color}
          turn={sideOf(chess.turn())}
          movable={answer || decision.answering ? undefined : color}
          dests={dests}
          lastMove={[last.from, last.to]}
          check={chess.inCheck()}
          onMove={byBoard}
        />
      }
    >
      {progress && (
        <p className="text-xs font-semibold tracking-wider text-warn-ink uppercase">
          {t('camp.program.progress', { done: progress.done, total: progress.total })}
        </p>
      )}
      <p className="text-sm">{t('camp.program.decide.ask', { move: san(asked.san) })}</p>
      <div className="flex flex-wrap gap-2">
        {question.options.map(({ uci, san: move }) => (
          <button
            key={uci}
            type="button"
            className={chip}
            aria-pressed={uci === chosen}
            disabled={!!answer || decision.answering}
            onClick={() => decision.choose(uci)}
          >
            {san(move)}
          </button>
        ))}
      </div>
      {!answer && !decision.hinted && (
        <button
          type="button"
          className={`${button} self-start max-md:hidden`}
          onClick={decision.hint}
        >
          {t('camp.program.decide.hint')}
        </button>
      )}
      {(decision.hinted || answer) && (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {question.hint.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {decision.failed && (
        <p role="alert" className="text-sm text-danger">
          {t('camp.program.decide.failed')}
        </p>
      )}
      {answer && (
        <section
          role="status"
          className={`flex flex-col gap-1 rounded-2xl border px-4 py-3 text-sm ${
            answer.correct ? 'border-accent/50 bg-accent/10' : 'border-danger/40 bg-danger/10'
          }`}
        >
          <p className="font-medium">
            {t(answer.correct ? 'camp.program.decide.right' : 'camp.program.decide.wrong')}
          </p>
          <p>{answer.text}</p>
          {answer.refutation.length > 0 && (
            <p>
              {t('camp.program.decide.refutation', { line: answer.refutation.map(san).join(' ') })}
            </p>
          )}
        </section>
      )}
      {answer && (
        <div className="flex flex-wrap gap-2">
          {finished && <BackToCamp className={primaryButton} />}
          <button
            type="button"
            className={finished ? button : primaryButton}
            onClick={decision.next}
          >
            {t('camp.program.decide.next')}
          </button>
        </div>
      )}
      {!(answer && finished) && <BackToCamp className={`${button} self-start max-md:hidden`} />}
    </BoardLayout>
  );
}
