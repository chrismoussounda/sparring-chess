import { useTranslation } from 'react-i18next';

interface Props {
  listening: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}

/** The mic inside a text field, on its right edge. */
export function MicButton({ listening, disabled, label, onClick }: Props) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={listening ? t('voice.mic.stopListening') : label}
      aria-pressed={listening}
      disabled={disabled && !listening}
      onClick={onClick}
      className="absolute inset-y-1 right-1 flex w-8 items-center justify-center rounded-lg text-muted after:absolute after:-inset-1 hover:bg-soft focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 aria-pressed:bg-danger aria-pressed:text-white"
    >
      {listening && (
        <span
          aria-hidden
          className="absolute inset-0 animate-ping rounded-lg bg-danger/30 motion-reduce:hidden"
        />
      )}
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}
