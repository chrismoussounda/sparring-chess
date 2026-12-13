import type { PlayerView } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { button, card, eyebrow, heading, primaryButton } from '../components/ui.js';
import { answerLevelUp } from './api.js';
import { usePlayer } from './usePlayer.js';

export function LevelUpCard({ username }: { username: string }) {
  const { t } = useTranslation();
  const player = usePlayer(username).data;
  const queryClient = useQueryClient();
  const answer = useMutation({
    mutationFn: (accept: boolean) => answerLevelUp(username, accept),
    onSuccess: (view: PlayerView) => queryClient.setQueryData(['player', username], view),
  });
  if (!player?.levelUp || player.level !== 'new') return null;
  return (
    <section className={`${card} p-5`} aria-labelledby="level-up">
      <div className="flex flex-col gap-1.5">
        <span className={eyebrow}>{t('level.up.eyebrow')}</span>
        <h2 id="level-up" className={`${heading} text-xl`}>
          {t('level.up.title')}
        </h2>
        <p className="text-sm text-muted" role={answer.error ? 'alert' : undefined}>
          {answer.error ? t('level.failed') : t('level.up.body')}
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={`${primaryButton} flex-1`}
          disabled={answer.isPending}
          onClick={() => answer.mutate(true)}
        >
          {t('level.up.switch')}
        </button>
        <button
          type="button"
          className={`${button} flex-1`}
          disabled={answer.isPending}
          onClick={() => answer.mutate(false)}
        >
          {t('level.up.later')}
        </button>
      </div>
    </section>
  );
}
