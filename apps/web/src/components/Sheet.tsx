import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Drawer } from 'vaul';
import { heading } from './ui';
import { useDesktop } from './useMedia';

interface SheetProps {
  title: ReactNode;
  /** Without it the sheet cannot be dismissed: Escape, the backdrop and dragging do nothing. */
  onClose?: () => void;
  children: ReactNode;
  /** Stays in view below the scrolling content, e.g. the buttons that submit a form. */
  footer?: ReactNode;
  className?: string;
}

/** A bottom sheet on phones, a centred modal dialog on desktop. */
export function Sheet({ title, onClose, children, footer, className = '' }: SheetProps) {
  const desktop = useDesktop();
  if (desktop)
    return (
      <Modal title={title} onClose={onClose} footer={footer} className={className}>
        {children}
      </Modal>
    );
  return (
    <Drawer.Root
      open
      dismissible={!!onClose}
      onOpenChange={(open) => {
        if (!open) onClose?.();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[96dvh] w-full max-w-md flex-col rounded-t-2xl bg-surface text-ink outline-none"
        >
          <Drawer.Handle className="mt-3 mb-1 !bg-line" />
          <div className={`flex flex-col gap-5 overflow-y-auto p-5 pt-2 ${className}`}>
            <Drawer.Title className={`${heading} text-xl`}>{title}</Drawer.Title>
            {children}
          </div>
          {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Modal({ title, onClose, children, footer, className }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el || el.open) return;
    el.showModal();
    // Chrome would focus the scrolling body and draw its ring around the whole content.
    el.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
      className="m-auto flex max-h-[90dvh] w-[min(36rem,calc(100%-4rem))] flex-col rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl outline-none backdrop:bg-black/50"
    >
      <div className={`flex flex-col gap-5 overflow-y-auto p-6 ${className}`}>
        <h2 id={titleId} className={`${heading} text-xl`}>
          {title}
        </h2>
        {children}
      </div>
      {footer && <div className="border-t border-line px-6 py-4">{footer}</div>}
    </dialog>
  );
}
