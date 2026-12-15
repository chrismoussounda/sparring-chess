import { START_FEN, type DrillLine, type DrillMode, type DrillResult } from '@sparring/shared';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { MoveButton } from '../components/MoveButton.js';
import { card, eyebrow } from '../components/ui.js';
import { sanLine } from '../games/explore.js';
import { useSan } from '../i18n/useSan.js';
import { isTarget, moveKey, shownMoves } from './drill.js';
import { numberedTokens } from './numbered.js';
import { walkLine } from './tree.js';

const RESULT_STYLE: Record<DrillResult, string> = {
  clean: 'text-accent',
  hinted: 'text-warn-ink',
  missed: 'text-danger',
};

const MARK: Partial<Record<DrillResult, { sign: string; style: string }>> = {
  hinted: { sign: '?!', style: 'text-warn-ink' },
  missed: { sign: '?', style: 'text-danger' },
};

/** A played line, each move showing its position, the moves answered badly marked. */
function PlayedLine({
  line,
  end,
  marks,
}: {
  line: DrillLine;
  end: number;
  marks?: ReadonlyMap<string, DrillResult>;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const shown = shownMoves(line, end);
  const moves = sanLine(
    START_FEN,
    walkLine(shown.map((move) => move.uci)).steps.map((step) => step.san),
  );
  const labels = numberedTokens(
    START_FEN,
    moves.map((move) => san(move.san)),
  );
  return moves.map((move, i) => {
    const result = marks?.get(moveKey(shown[i]!));
    const mark = result && MARK[result];
    return (
      <Fragment key={i}>
        {i > 0 && ' '}
        <MoveButton move={move} label={labels[i]!} plain />
        {mark && (
          <span className={`font-semibold ${mark.style}`}>
            <span aria-hidden>{mark.sign}</span>
            <span className="sr-only">{t(`drill.lines.result.${result}`)}</span>
          </span>
        )}
      </Fragment>
    );
  });
}

/** Lines still ahead show only how many moves they ask, so a review never gives answers away. */
export function SessionLines(props: {
  lines: readonly DrillLine[];
  mode: DrillMode;
  current: number;
  ply: number;
  ends: readonly number[];
  results: readonly (DrillResult | undefined)[];
  done: ReadonlySet<string>;
  /** Each answered move's result, to mark the ones answered badly. */
  marks?: ReadonlyMap<string, DrillResult>;
  phones?: boolean;
}) {
  const { t } = useTranslation();
  const left = (line: DrillLine, from: number) =>
    line.moves.slice(from).filter((move) => isTarget(move, props.mode, props.done)).length;
  return (
    <section
      className={`${card} ${props.phones ? '' : 'hidden md:flex'}`}
      aria-labelledby="session-lines"
    >
      <h2 id="session-lines" className={eyebrow}>
        {t('drill.lines.title')}
      </h2>
      <ol className="flex flex-col gap-2 text-sm">
        {props.lines.map((line, index) => {
          const end = props.ends[index];
          const result = props.results[index];
          const now = index === props.current;
          const count = left(line, now ? props.ply : 0);
          return (
            <li
              key={index}
              aria-current={now ? 'step' : undefined}
              className={`flex flex-col gap-0.5 rounded-xl px-3 py-2 ${now ? 'bg-soft' : ''}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">
                  {t('drill.lines.line', { number: index + 1 })}
                </span>
                {end !== undefined && result ? (
                  <span className={`text-xs font-semibold ${RESULT_STYLE[result]}`}>
                    {t(`drill.lines.result.${props.mode === 'learn' ? 'learned' : result}`)}
                  </span>
                ) : (
                  end === undefined && (
                    <span className="text-xs text-muted">
                      {t(`drill.lines.left.${props.mode}`, { count })}
                    </span>
                  )
                )}
              </span>
              {end !== undefined && (
                <span className="leading-relaxed tabular-nums">
                  <PlayedLine line={line} end={end} marks={props.marks} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
