import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';

/**
 * Opens a <dialog> as a modal while it is mounted, then gives focus back to what had it:
 * unmounting an open dialog skips the focus return that `close()` does.
 * Without `onDismiss`, Escape and the backdrop do nothing.
 */
export function useModalDialog(
  ref: RefObject<HTMLDialogElement | null>,
  onDismiss: (() => void) | undefined,
  afterOpen?: (el: HTMLDialogElement) => void,
) {
  const pressedBackdrop = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    mounted.current = true;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) {
      el.showModal();
      afterOpen?.(el);
    }
    return () => {
      mounted.current = false;
      if (el.open) el.close();
      if (opener?.isConnected) opener.focus();
    };
    // Opens once per mount; later callbacks only matter for dismissing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    onKeyDown: (event: KeyboardEvent<HTMLDialogElement>) => {
      if (event.key !== 'Escape') return;
      // Browsers may let a repeated Escape close the dialog even when `cancel` is prevented.
      event.preventDefault();
      onDismiss?.();
    },
    onCancel: (event: SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      onDismiss?.();
    },
    onClose: (event: SyntheticEvent<HTMLDialogElement>) => {
      if (mounted.current && !event.currentTarget.open) event.currentTarget.showModal();
    },
    // A text selection dragged out onto the backdrop must not count as a backdrop click.
    onPointerDown: (event: PointerEvent<HTMLDialogElement>) => {
      pressedBackdrop.current = event.target === event.currentTarget;
    },
    onClick: (event: MouseEvent<HTMLDialogElement>) => {
      if (pressedBackdrop.current && event.target === event.currentTarget) onDismiss?.();
      pressedBackdrop.current = false;
    },
  };
}
