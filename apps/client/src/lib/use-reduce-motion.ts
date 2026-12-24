import { useSyncExternalStore } from 'react';
import { useSettings } from '../state/settings';

// jsdom has no matchMedia.
const query =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const subscribe = (onChange: () => void) => {
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
};

/** True when Settings says "Always reduce", or when the system asks for less motion. */
export function useReduceMotion(): boolean {
  const system = useSyncExternalStore(subscribe, () => query?.matches ?? false);
  const always = useSettings((s) => s.reduceMotion === 'on');
  return always || system;
}
