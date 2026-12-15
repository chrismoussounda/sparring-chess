import { parseUci, scorePicks, type ThinkingProfile } from '@sparring/shared';
import { routineAnswers } from '@sparring/tactics';
import { useQueryClient } from '@tanstack/react-query';
import { Chess } from 'chess.js';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sanOf } from '../games/review.js';
import { useDevice } from '../players/device.js';
import { useSan } from '../i18n/useSan.js';
import { saveThinkingRun, thinkingProfileKey } from '../thinking/api.js';
import { forcingChips } from '../thinking/routine.js';
import { CoachText } from './CoachText.js';
import { ChipGroup } from './ThinkingRoutine.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button, primaryButton } from './ui.js';

export interface BlunderCheckProps {
  fen: string;
  uci: string;
  onPlay: () => void;
  onCancel: () => void;
  onStopAsking: () => void;
}

/** Holds the player's move until they name the opponent's checks, captures and threats after it. */
export function BlunderCheck({ fen, uci, onPlay, onCancel, onStopAsking }: BlunderCheckProps) {
  const { t } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const handle = useDevice()?.username;
  const [after] = useState(() => {
    const chess = new Chess(fen);
    chess.move(parseUci(uci));
    return chess.fen();
  });
  const [forcing] = useState(() => routineAnswers(after).forcing.mine);
  const [chips] = useState(() => forcingChips(after, forcing, 'b:'));
  const [picks, setPicks] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const move = san(sanOf(fen, uci));
  const expected = chips.filter((c) => c.answer).map((c) => c.key);

  const check = () => {
    setChecked(true);
    const score = scorePicks(picks, expected);
    saveThinkingRun({ source: 'blunder', fen: after, scores: { forcing: score }, guided: false })
      .then(
        (next) =>
          next && queryClient.setQueryData<ThinkingProfile>(thinkingProfileKey(handle), next),
      )
      .catch(() => {});
  };
  const found = picks.filter((p) => expected.includes(p)).length;
  const result =
    expected.length === 0
      ? t('blunderCheck.none')
      : t('blunderCheck.found', { count: expected.length, found });
  useSpeak(
    checked ? result : sentences([t('blunderCheck.title', { move }), t('blunderCheck.text')]),
    { channel: 'feedback' },
  );

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2 rounded-2xl border border-accent bg-surface px-4 py-3 text-sm max-md:px-3 max-md:py-2"
    >
      <p className="font-semibold">
        <CoachText text={t('blunderCheck.title', { move })} fens={[fen]} />
      </p>
      <p>{t('blunderCheck.text')}</p>
      <ChipGroup
        label={null}
        chips={chips}
        picks={picks}
        checked={checked}
        onToggle={(key) =>
          !checked && setPicks((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]))
        }
      />
      {checked && <p className="font-semibold">{result}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={onCancel}>
          {t('blunderCheck.other')}
        </button>
        {checked ? (
          <button type="button" className={primaryButton} onClick={onPlay}>
            {t('blunderCheck.play', { move })}
          </button>
        ) : (
          <button type="button" className={primaryButton} onClick={check}>
            {t('thinking.check')}
          </button>
        )}
      </div>
      <div className="flex justify-between gap-3 text-xs text-muted">
        {!checked && (
          <button type="button" className="underline underline-offset-4" onClick={onPlay}>
            {t('blunderCheck.play', { move })}
          </button>
        )}
        <button
          type="button"
          className="ml-auto underline underline-offset-4"
          onClick={() => {
            onStopAsking();
            onPlay();
          }}
        >
          {t('blunderCheck.stopAsking')}
        </button>
      </div>
    </section>
  );
}
