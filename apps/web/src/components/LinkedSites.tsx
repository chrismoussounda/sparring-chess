import type { LinkSource, PlayerView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../account/useConfirm.js';
import { canUnlinkSite, linkedSources, usernameOn } from '../players/imports.js';
import { useSync } from '../players/useSync.js';
import { useUnlinkSite } from '../players/useUnlinkSite.js';
import { button, card, heading } from './ui.js';

/** The sites this player's games come from. */
export function LinkedSites({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const unlink = useUnlinkSite(player.handle);
  const sync = useSync(player);
  const sources = linkedSources(player);
  if (sources.length === 0) return null;

  const ask = async (source: LinkSource) => {
    const ok = await confirm({
      title: t('linked.confirm', { source: t(`sources.${source}`) }),
      body: t('linked.confirmBody'),
      confirmLabel: t('linked.unlink'),
      danger: true,
    });
    if (ok) unlink.mutate(source);
  };

  return (
    <section aria-labelledby="linked-title" className={card}>
      <h2 id="linked-title" className={`${heading} text-lg`}>
        {t('linked.title')}
      </h2>
      <ul className="flex flex-col gap-3">
        {sources.map((source) => {
          const site = t(`sources.${source}`);
          const found = player.imports.find((i) => i.source === source);
          return (
            <li
              key={source}
              className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">
                  {site} · {usernameOn(player, source)}
                </p>
                <p className="text-xs text-muted">
                  {found?.lastSyncAt || found?.games
                    ? t('linked.games', { count: found.games })
                    : t('linked.waiting')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 empty:hidden">
                {found?.more && (
                  <button
                    type="button"
                    className={button}
                    disabled={sync.busy}
                    onClick={() => sync.start(true)}
                  >
                    {t(sync.busy ? 'linked.importing' : 'linked.older')}
                  </button>
                )}
                {canUnlinkSite(player, source) && (
                  <button
                    type="button"
                    className={button}
                    aria-label={t('linked.unlinkSite', { source: site })}
                    disabled={unlink.isPending || sync.busy}
                    onClick={() => void ask(source)}
                  >
                    {t('linked.unlink')}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {(unlink.isError || sync.failed) && (
        <p role="alert" className="text-sm text-danger">
          {t('link.failed')}
        </p>
      )}
      {dialog}
    </section>
  );
}
