import {
  shownEstimate,
  SKILL_GROUPS,
  type BadgeView,
  type PlayEstimate,
  type SkillLevel,
  type SkillView,
} from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { card, heading } from '../components/ui.js';
import { LoadError } from '../components/LoadError.js';
import { fetchBadges, fetchSkills } from './api.js';
import { badgeName, skillName } from './badgeName.js';

const SOLID: SkillLevel = 3;

const markStyle: Record<SkillLevel, string> = {
  0: 'border-line text-muted',
  1: 'border-accent text-ink',
  2: 'border-accent text-ink',
  3: 'border-accent bg-accent text-accent-ink',
};

function SkillRow({ skill }: { skill: SkillView }) {
  const { t } = useTranslation();
  const name = skillName(t, skill.key);
  return (
    <li className="flex items-center gap-3 py-2">
      <span
        aria-hidden
        className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${markStyle[skill.level]}`}
      >
        {skill.level === SOLID ? '✓' : skill.level || ''}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={`text-sm font-medium ${skill.level === 0 ? 'text-muted' : 'text-ink'}`}>
          {name}
        </span>
        <span
          role="meter"
          aria-valuemin={0}
          aria-valuemax={SOLID}
          aria-valuenow={skill.level}
          aria-label={name}
          className="grid grid-cols-3 gap-1"
        >
          {[1, 2, 3].map((step) => (
            <span
              key={step}
              className={`h-1.5 rounded-full ${skill.level >= step ? 'bg-accent' : 'bg-line'}`}
            />
          ))}
        </span>
      </span>
      <span className="w-24 shrink-0 text-right text-xs text-muted">
        {t(`progress.skills.levels.${skill.level}`)}
      </span>
    </li>
  );
}

function Estimate({ estimate }: { estimate: PlayEstimate | null }) {
  const { t } = useTranslation();
  if (!estimate) return <p className="my-2 text-sm text-muted">{t('progress.estimate.none')}</p>;
  return (
    <div className="my-2 flex flex-col gap-0.5 rounded-2xl bg-soft px-4 py-3 text-soft-ink">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-sm font-medium">{t('progress.estimate.label')}</span>
        <strong className="text-xl tabular-nums">
          {t('progress.estimate.value', { rating: shownEstimate(estimate.rating) })}
        </strong>
      </p>
      <p className="text-xs opacity-75">{t('progress.estimate.note')}</p>
    </div>
  );
}

export function SkillMap({ username }: { username: string }) {
  const { t } = useTranslation();
  const skills = useQuery({
    queryKey: ['skills', username],
    queryFn: () => fetchSkills(username),
  });
  const list = skills.data?.skills ?? [];
  const solid = list.filter((s) => s.level === SOLID).length;
  return (
    <section className={`${card} gap-1 p-5`}>
      <div className="flex items-baseline gap-2">
        <h2 className={`${heading} text-xl`}>{t('progress.skills.title')}</h2>
        {skills.data && (
          <span className="ml-auto text-sm text-muted tabular-nums">
            {t('progress.skills.solid', { solid, total: list.length })}
          </span>
        )}
      </div>
      {skills.data && <Estimate estimate={skills.data.estimate} />}
      <p className="text-sm text-muted">{t('progress.skills.note')}</p>
      {skills.error ? (
        <LoadError text={t('progress.skills.failed')} onRetry={skills.refetch} />
      ) : (
        SKILL_GROUPS.map((group) => {
          const items = list.filter((s) => s.group === group);
          if (!items.length) return null;
          return (
            <div key={group} className="flex flex-col pt-3">
              <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
                {t(`progress.skills.groups.${group}`)}
              </h3>
              <ul className="flex flex-col divide-y divide-line">
                {items.map((skill) => (
                  <SkillRow key={skill.key} skill={skill} />
                ))}
              </ul>
            </div>
          );
        })
      )}
    </section>
  );
}

function Badge({ badge }: { badge: BadgeView }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex w-28 shrink-0 flex-col items-center gap-1 rounded-2xl bg-soft p-3 text-center text-soft-ink">
      <span aria-hidden className="text-2xl">
        🏅
      </span>
      <span className="text-sm font-semibold">{badgeName(t, badge.key)}</span>
      <span className="text-xs opacity-75">
        {new Date(badge.earnedAt).toLocaleDateString(i18n.language, {
          day: 'numeric',
          month: 'short',
        })}
      </span>
    </li>
  );
}

export function BadgesCard({ username }: { username: string }) {
  const { t } = useTranslation();
  const badges = useQuery({
    queryKey: ['badges', username],
    queryFn: () => fetchBadges(username),
  });
  const list = badges.data?.badges ?? [];
  return (
    <section className={`${card} p-5`}>
      <h2 className={`${heading} text-xl`}>{t('progress.badges.title')}</h2>
      {list.length ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {list.map((badge) => (
            <Badge key={badge.key} badge={badge} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          {badges.error ? t('progress.badges.failed') : t('progress.badges.empty')}
        </p>
      )}
    </section>
  );
}
