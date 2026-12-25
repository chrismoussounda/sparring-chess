import { campPlan, OPENINGS, sideOf, type Side } from '@sparring/shared';
import { Chess } from 'chess.js';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { Segmented } from '../components/controls/Segmented.js';
import { Select } from '../components/controls/Select.js';
import { card, primaryButton } from '../components/ui.js';
import { openingPreview } from './game.js';
import { CAMP_RATINGS } from './search.js';
import type { CampSetup } from './useCamp.js';

const FREE = 'free';
const NO_DESTS = new Map<string, string[]>();
const ignoreMove = () => {};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold text-ink">{label}</legend>
      {children}
    </fieldset>
  );
}

/**
 * The camp's settings beside a board that shows where the chosen opening leads.
 * `inProgress` holds the plans of the camps already begun, which these settings resume.
 */
export function CampSetupForm({
  onStart,
  inProgress,
  before,
}: {
  onStart: (setup: CampSetup) => void;
  inProgress: ReadonlySet<string>;
  before?: ReactNode;
}) {
  const { t } = useTranslation();
  const [color, setColor] = useState<Side>('white');
  const [opening, setOpening] = useState<string>(FREE);
  const [personality, setPersonality] = useState<CampSetup['personality']>('human');
  const [elo, setElo] = useState<number>(1200);
  const preview = useMemo(() => openingPreview(opening === FREE ? null : opening), [opening]);
  const turn = sideOf(new Chess(preview.fen).turn());
  const setup: CampSetup = { color, opening: opening === FREE ? null : opening, elo, personality };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-6">
      <div className="hidden w-[min(calc(100dvh-6rem),max(55%,100%-24rem))] shrink-0 md:block tall:hidden">
        <Board
          fen={preview.fen}
          orientation={color}
          turn={turn}
          dests={NO_DESTS}
          lastMove={preview.lastMove}
          check={false}
          onMove={ignoreMove}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4 md:max-h-full md:max-w-xl md:flex-1 md:self-start md:overflow-y-auto tall:mx-auto tall:w-full">
        {before}
        <section className={`${card} p-5`}>
          <p className="text-sm text-muted">{t('camp.intro')}</p>
          <Field label={t('camp.setup.opening')}>
            <Select
              label={t('camp.setup.opening')}
              value={opening}
              options={[
                { value: FREE, label: t('camp.setup.free') },
                ...OPENINGS.map((o) => ({
                  value: o.id,
                  label: `${o.eco} · ${t(`openings.${o.id}`)}`,
                })),
              ]}
              onChange={setOpening}
            />
          </Field>
          <Field label={t('camp.setup.color')}>
            <Segmented
              label={t('camp.setup.color')}
              value={color}
              options={(['white', 'black'] as const).map((value) => ({
                value,
                label: t(`camp.setup.colors.${value}`),
              }))}
              onChange={setColor}
            />
          </Field>
          <Field label={t('camp.setup.opponent')}>
            <Segmented
              label={t('camp.setup.opponent')}
              value={personality}
              options={(['human', 'limited'] as const).map((value) => ({
                value,
                label: t(`camp.setup.opponents.${value}`),
              }))}
              onChange={setPersonality}
            />
          </Field>
          <Field label={t('camp.setup.rating')}>
            <Segmented
              label={t('camp.setup.rating')}
              value={elo}
              options={CAMP_RATINGS.map((value) => ({ value, label: String(value) }))}
              onChange={setElo}
            />
          </Field>
          <button type="button" className={primaryButton} onClick={() => onStart(setup)}>
            {t(inProgress.has(campPlan(setup)) ? 'camp.setup.resume' : 'camp.setup.start')}
          </button>
        </section>
      </div>
    </div>
  );
}
