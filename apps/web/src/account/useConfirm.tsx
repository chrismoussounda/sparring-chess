import { useCallback, useState } from 'react';
import { ConfirmDialog, type ConfirmOptions } from '../components/controls/ConfirmDialog';

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/**
 * Replaces window.confirm: `if (await confirm({ title })) …`. Render `dialog` once in the component.
 * A modal <dialog> keeps the rest of the page inert and returns focus to the button that asked.
 */
export function useConfirm() {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...options, resolve });
      }),
    [],
  );
  const dialog = pending ? (
    <ConfirmDialog
      {...pending}
      onClose={(ok) => {
        pending.resolve(ok);
        setPending(null);
      }}
    />
  ) : null;
  return { confirm, dialog };
}
