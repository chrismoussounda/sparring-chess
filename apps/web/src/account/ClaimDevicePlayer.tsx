import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { primaryButton } from '../components/ui.js';
import { useDevice } from '../players/device.js';
import { usePlayer } from '../players/usePlayer.js';
import { errorKey } from './account.js';
import { claimPlayer } from './api.js';
import { useAccount } from './useAccount.js';

/** A player with no chess.com account is proved by the device that created it. */
export function ClaimDevicePlayer({ owned }: { owned: string[] }) {
  const { t } = useTranslation();
  const device = useDevice();
  const { refresh } = useAccount();
  const handle = device?.token && !owned.includes(device.username) ? device.username : null;
  const player = usePlayer(handle);
  const claim = useMutation({
    mutationFn: () => claimPlayer(handle!),
    onSuccess: () => void refresh(),
  });
  if (!handle || player.data?.origin !== 'sparring') return null;
  const name = player.data.displayName;
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-soft p-3 text-sm text-soft-ink">
      <p>{t('account.claimDevice.body', { name })}</p>
      {claim.error && (
        <p className="text-danger" role="alert">
          {t(errorKey(claim.error, {}))}
        </p>
      )}
      <button
        type="button"
        className={`${primaryButton} self-start`}
        disabled={claim.isPending}
        onClick={() => claim.mutate()}
      >
        {t('account.claimDevice.button', { name })}
      </button>
    </div>
  );
}
