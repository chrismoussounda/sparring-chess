import { OPENINGS, type Personality, type Side } from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../components/controls/Segmented.js';
import { Select } from '../components/controls/Select.js';
import { card, primaryButton } from '../components/ui.js';
import { CAMP_RATINGS } from './search.js';
import type { CampSetup } from './useCamp.js';

const FREE = 'free';

export function CampSetupForm({ onStart }: { onStart: (setup: CampSetup) => void }) {
  const { t } = useTranslation();
  const [color, setColor] = useState<Side>('white');
  const [opening, setOpening] = useState<string>(FREE);
  const [personality, setPersonality] = useState<Personality>('human');
  const [elo, setElo] = useState<number>(1200);
  return (
    <section className={`${card} max-w-xl`}>
      <Select
        label={t('camp.setup.opening')}
        value={opening}
        options={[
          { value: FREE, label: t('camp.setup.free') },
          ...OPENINGS.map((o) => ({ value: o.id, label: `${o.eco} · ${t(`openings.${o.id}`)}` })),
        ]}
        onChange={setOpening}
      />
      <Segmented
        label={t('camp.setup.color')}
        value={color}
        options={(['white', 'black'] as const).map((value) => ({
          value,
          label: t(`camp.setup.colors.${value}`),
        }))}
        onChange={setColor}
      />
      <Segmented
        label={t('camp.setup.opponent')}
        value={personality}
        options={(['human', 'limited'] as const).map((value) => ({
          value,
          label: t(`camp.setup.opponents.${value}`),
        }))}
        onChange={setPersonality}
      />
      <Segmented
        label={t('camp.setup.rating')}
        value={elo}
        options={CAMP_RATINGS.map((value) => ({ value, label: String(value) }))}
        onChange={setElo}
      />
      <button
        type="button"
        className={primaryButton}
        onClick={() =>
          onStart({ color, opening: opening === FREE ? null : opening, elo, personality })
        }
      >
        {t('camp.setup.start')}
      </button>
    </section>
  );
}
