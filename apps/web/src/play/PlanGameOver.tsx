import { PLAN_GAME_MIN_PLIES } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { primaryButton } from '../components/ui.js';
import { usePlan } from '../training/usePlan.js';

/**
 * After a game: whether it counted for today's plan, and the way back while the plan is open, in
 * one row with the other actions.
 */
export function PlanGameOver({
  plan: withPlan,
  plies,
  children,
}: {
  plan: boolean;
  plies: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { plan } = usePlan(withPlan);
  const open = withPlan && !!plan && !plan.done;
  const game = open ? plan.items.find((item) => item.kind === 'game') : undefined;
  const short = !!game && !game.done && plies < PLAN_GAME_MIN_PLIES;
  return (
    <div className="flex flex-col gap-2">
      {short && (
        <p className="text-sm text-muted">
          {t('play.planGame.tooShort', { moves: PLAN_GAME_MIN_PLIES / 2 })}
        </p>
      )}
      <div className={`grid gap-2 ${open ? 'grid-cols-2' : ''}`}>
        {open && (
          <Link to="/" className={`${primaryButton} text-center`}>
            {t('play.planGame.backToPlan')}
          </Link>
        )}
        {children}
      </div>
    </div>
  );
}
