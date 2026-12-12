import { lessonById, pickLanguage } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { NeedsPlayer } from '../../components/EmptyState.js';
import { Bone, SkeletonRows } from '../../components/Skeleton.js';
import { PageHeader } from '../../components/PageHeader.js';
import { LoadError } from '../../components/LoadError.js';
import { button, card, chip, eyebrow, heading, primaryButton } from '../../components/ui.js';
import { findLesson } from '../../learn/path.js';
import { useLearn } from '../../learn/useLearn.js';
import { useReviewCount } from '../../review/useReview.js';
import { UnitPanel, UnitPath } from './UnitPath.js';

export function LearnPage() {
  const { t, i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const { handle, view, failed, retry, selected, select } = useLearn();
  const next = view?.next ? findLesson(view, view.next) : null;
  const toReview = useReviewCount();

  return (
    <main className="flex grow flex-col gap-5 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('learn.title')} />
      <h1 className="sr-only">{t('learn.title')}</h1>
      <p className="max-w-prose text-sm text-muted">{t('learn.intro')}</p>
      {handle && toReview > 0 && (
        <Link to="/review" className={`${chip} self-start`}>
          {t('learn.reviewCount', { count: toReview })}
        </Link>
      )}
      {!handle ? (
        <NeedsPlayer text={t('needsPlayer.learn')} />
      ) : failed ? (
        <LoadError text={t('learn.loadFailed')} onRetry={retry} />
      ) : !view ? (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={card}>
              <Bone className="h-3 w-20" />
              <Bone className="h-5 w-1/2" />
              <Bone className="h-10 w-28 rounded-xl" />
            </section>
            <VisionCard />
          </div>
          <section className="flex flex-col gap-3">
            <h2 className={heading}>{t('learn.path')}</h2>
            <SkeletonRows label={t('learn.loading')} rows={4} />
          </section>
        </>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={card} aria-labelledby="learn-next">
              {next ? (
                <>
                  <h2 id="learn-next" className={eyebrow}>
                    {t('learn.upNext')}
                  </h2>
                  <div className="flex flex-col">
                    <span className="text-sm text-muted">{t(`placement.units.${next.unit}`)}</span>
                    <span className={`${heading} text-lg`}>
                      {lessonById(next.lesson.id)?.title[language]}
                    </span>
                  </div>
                  <Link
                    to="/learn/$id"
                    params={{ id: next.lesson.id }}
                    className={`${primaryButton} self-start`}
                  >
                    {t('learn.start')}
                  </Link>
                </>
              ) : (
                <p id="learn-next" className="text-sm">
                  {t('learn.allDone')}
                </p>
              )}
            </section>
            <VisionCard />
          </div>
          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] lg:items-start lg:gap-6">
            <section aria-labelledby="learn-path" className="flex flex-col gap-3">
              <h2 id="learn-path" className={heading}>
                {t('learn.path')}
              </h2>
              <UnitPath view={view} selected={selected} onSelect={select} />
            </section>
            {selected && (
              <div className="hidden lg:sticky lg:top-6 lg:block">
                <UnitPanel view={view} unit={selected} />
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function VisionCard() {
  const { t } = useTranslation();
  return (
    <section className={card} aria-labelledby="learn-vision">
      <div className="flex flex-col gap-1">
        <h2 id="learn-vision" className={`${heading} text-lg`}>
          {t('vision.card.title')}
        </h2>
        <p className="text-sm text-muted">{t('vision.card.text')}</p>
      </div>
      <Link to="/learn/vision" className={`${button} self-start`}>
        {t('vision.card.open')}
      </Link>
    </section>
  );
}
