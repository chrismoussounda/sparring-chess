import { useRef, useState } from 'react';
import { button } from '../ui';

interface FilePickerProps {
  label: string;
  /** Shown beside the button until a file is picked. */
  empty: string;
  accept?: string;
  onFile: (file: File) => void;
  className?: string;
}

/** A button that opens the file chooser and then names the picked file; the input stays hidden. */
export function FilePicker({ label, empty, accept, onFile, className = '' }: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  return (
    <div className={`flex min-w-0 items-center gap-3 ${className}`}>
      <input
        ref={input}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setName(file.name);
          onFile(file);
        }}
      />
      <button
        type="button"
        className={`${button} inline-flex shrink-0 items-center gap-2`}
        onClick={() => input.current?.click()}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor">
          <path
            d="M10 13V3m0 0L6 7m4-4 4 4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {label}
      </button>
      <span className={`min-w-0 truncate text-sm ${name ? 'text-ink' : 'text-muted'}`}>
        {name ?? empty}
      </span>
    </div>
  );
}
