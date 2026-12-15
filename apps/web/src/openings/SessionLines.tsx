import { START_FEN, type DrillLine, type DrillMode, type DrillResult } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { card, eyebrow } from '../components/ui.js';
import { CoachText } from '../components/CoachText.js';
import { useSan } from '../i18n/useSan.js';
import { boardMoves, isTarget } from './drill.js';
import { lineText, walkLine } from './tree.js';

const RESULT_STYLE: Record<DrillResult, string> = {
  clean: 'text-accent',
  hinted: 'text-warn-ink',
  missed: 'text-danger',
};

/** Lines still ahead show only how many moves they ask, so a review never gives answers away. */
export function SessionLines(props: {
  lines: readonly DrillLine[];
  mode: DrillMode;
  current: number;
  ply: number;
  ends: readonly number[];
  results: readonly (DrillResult | undefined)[];
  done: ReadonlySet<string>;
  phones?: boolean;
}) {
  const { t } = useTranslation();
  const san = useSan();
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
                <span className="text-muted tabular-nums">
                  <CoachText
                    text={lineText(walkLine(boardMoves(line, end)).steps.map((s) => san(s.san)))}
                    fens={[START_FEN]}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
