import { useEffect, useState } from 'react';

/** `value`, once it has stopped changing for `delay` ms: a search box asks the server once typing pauses, not per key. */
export function useDebouncedValue(value, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
