import { useMutation } from '@tanstack/react-query';
import { forgetPlan } from '../training/usePlan.js';
import { deleteAccount, signOut } from './api.js';
import { useAccount } from './useAccount.js';

/** Signs out, or deletes the account with `mutate(true)`. */
export function useLeaveAccount() {
  const { signedOut } = useAccount();
  return useMutation({
    mutationFn: (remove: boolean) => (remove ? deleteAccount() : signOut()),
    onSuccess: (_, remove) => {
      forgetPlan();
      signedOut(remove);
    },
  });
}
