import { campPlan, OPENINGS, sideOf, type SavedCampView } from '@sparring/shared';
import { Chess } from 'chess.js';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/board/Board.js';
import { Segmented } from '../components/controls/Segmented.js';
import { Select } from '../components/controls/Select.js';
import { card, primaryButton } from '../components/ui.js';
import { openingPreview } from './game.js';
import { CAMP_RATINGS } from './search.js';
import { loadSetup, saveSetup } from './setup.js';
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
 * `saved` holds the camps already played by plan, which the same settings open again.
 */
export function CampSetupForm({
  onStart,
  saved,
  before,
}: {
  onStart: (setup: CampSetup) => void;
  saved: ReadonlyMap<string, SavedCampView>;
  before?: ReactNode;
}) {
  const { t } = useTranslation();
  const [setup, setSetup] = useState(loadSetup);
  const { color, opening, elo, personality } = setup;
  const change = (changed: Partial<CampSetup>) => {
    const next = { ...setup, ...changed };
    setSetup(next);
    saveSetup(next);
  };
  const preview = useMemo(() => openingPreview(opening), [opening]);
  const turn = sideOf(new Chess(preview.fen).turn());
  const same = saved.get(campPlan(setup));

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
              value={opening ?? FREE}
              options={[
                { value: FREE, label: t('camp.setup.free') },
                ...OPENINGS.map((o) => ({
                  value: o.id,
                  label: `${o.eco} · ${t(`openings.${o.id}`)}`,
                })),
              ]}
              onChange={(value) => change({ opening: value === FREE ? null : value })}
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
              onChange={(value) => change({ color: value })}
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
              onChange={(value) => change({ personality: value })}
            />
          </Field>
          <Field label={t('camp.setup.rating')}>
            <Segmented
              label={t('camp.setup.rating')}
              value={elo}
              options={CAMP_RATINGS.map((value) => ({ value, label: String(value) }))}
              onChange={(value) => change({ elo: value })}
            />
          </Field>
          <button type="button" className={primaryButton} onClick={() => onStart(setup)}>
            {t(!same ? 'camp.setup.start' : same.over ? 'camp.setup.view' : 'camp.setup.resume')}
          </button>
        </section>
      </div>
    </div>
  );
}
