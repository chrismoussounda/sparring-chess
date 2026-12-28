import {
  programId,
  type CampOpeningView,
  type CampProgramView,
  type RepertoireColor,
} from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../components/controls/Segmented.js';
import { Select } from '../components/controls/Select.js';
import { card, heading, primaryButton } from '../components/ui.js';
import { useCampOpenings, useStartProgram } from './usePrograms.js';

/** Picks the opening of the next programme, the ones the player meets most first. */
export function NewProgram({ followed }: { followed: readonly CampProgramView[] }) {
  const { t } = useTranslation();
  const openings = useCampOpenings();
  const start = useStartProgram();
  const [side, setSide] = useState<RepertoireColor | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const taken = new Set(followed.map((view) => view.id));
  const free = (openings.data ?? []).filter((o) => !taken.has(programId(o.opening, o.color)));
  const color = side ?? free[0]?.color ?? 'white';
  const offered = free.filter((o) => o.color === color);
  const choice = offered.find((o) => o.opening === picked) ?? offered[0];
  if (!choice && !side) return null;

  const label = ({ opening, games, score }: CampOpeningView) => {
    const name = t(`openings.${opening}`);
    if (score === null) return name;
    return t('camp.program.met', {
      opening: name,
      count: games,
      score: Math.round(score * 100),
    });
  };

  return (
    <section className={`${card} p-5`} aria-labelledby="new-program">
      <h2 id="new-program" className={heading}>
        {t('camp.program.new')}
      </h2>
      <p className="text-sm text-muted">{t('camp.program.newHint')}</p>
      <Segmented
        label={t('camp.program.side')}
        value={color}
        options={(['white', 'black'] as const).map((value) => ({
          value,
          label: t(`camp.setup.colors.${value}`),
        }))}
        onChange={setSide}
      />
      {choice && (
        <>
          <Select
            label={t('camp.program.opening')}
            value={choice.opening}
            options={offered.map((o) => ({ value: o.opening, label: label(o) }))}
            onChange={setPicked}
          />
          <button
            type="button"
            className={primaryButton}
            disabled={start.isPending}
            onClick={() => start.mutate({ opening: choice.opening, color })}
          >
            {t('camp.program.build')}
          </button>
        </>
      )}
      {start.isError && (
        <p role="alert" className="text-sm text-danger">
          {t('camp.program.failed')}
        </p>
      )}
    </section>
  );
}
