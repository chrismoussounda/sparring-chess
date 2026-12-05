import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { button, dangerButton, heading, primaryButton } from '../ui';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger,
  onClose,
}: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={body ? bodyId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose(false);
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3 p-5">
        <h2 id={titleId} className={`${heading} text-lg leading-snug`}>
          {title}
        </h2>
        {body && (
          <div id={bodyId} className="text-sm text-muted">
            {body}
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" autoFocus className={button} onClick={() => onClose(false)}>
            {cancelLabel ?? t('dialog.cancel')}
          </button>
          <button
            type="button"
            className={danger ? dangerButton : primaryButton}
            onClick={() => onClose(true)}
          >
            {confirmLabel ?? t('dialog.continue')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
