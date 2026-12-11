import { PLAN_GAME_MIN_PLIES } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { button } from '../components/ui.js';
import { usePlan } from '../training/usePlan.js';

/** After a game: whether it counted for today's plan, and the way back while the plan is open. */
export function PlanGameOver({ plies }: { plies: number }) {
  const { t } = useTranslation();
  const { plan } = usePlan(true);
  if (!plan || plan.done) return null;
  const game = plan.items.find((item) => item.kind === 'game');
  const short = !!game && !game.done && plies < PLAN_GAME_MIN_PLIES;
  return (
    <div className="flex flex-col gap-2">
      {short && (
        <p className="text-sm text-muted">
          {t('play.planGame.tooShort', { moves: PLAN_GAME_MIN_PLIES / 2 })}
        </p>
      )}
      <Link to="/" className={`${button} self-start text-center`}>
        {t('play.planGame.backToPlan')}
      </Link>
    </div>
  );
}
