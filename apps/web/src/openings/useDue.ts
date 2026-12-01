import type { RepertoireDue } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { fetchDue } from './api.js';

/** Pass a value that changes when the repertoire changes to fetch the counts again. */
export function useDue(version?: unknown) {
  const [due, setDue] = useState<RepertoireDue | null>(null);
  useEffect(() => {
    let live = true;
    fetchDue()
      .then((result) => live && setDue(result))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [version]);
  return due;
}
