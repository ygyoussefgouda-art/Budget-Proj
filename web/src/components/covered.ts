import { useRef, useSyncExternalStore } from 'react';

/** Open sheets and dialogs, newest last (Overlays.tsx adds and removes them). */
const layers: symbol[] = [];
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

export const openLayer = (me: symbol) => (layers.push(me), tell());
export const closeLayer = (me: symbol) => (layers.splice(layers.indexOf(me), 1), tell());
export const isTopLayer = (me: symbol) => layers[layers.length - 1] === me;

const watch = (w: () => void) => (watchers.add(w), () => void watchers.delete(w));

/** Whether a sheet or dialog is open over the page. */
export const useCovered = () => useSyncExternalStore(watch, () => layers.length > 0);

/**
 * 5.7.0: the value as it last was with nothing on top of the page. A page's numbers and water change once the sheet that
 * changed them is out of the way, so the change is seen. Not for use inside a sheet (it would never move there).
 */
export function useUncovered<T>(value: T): T {
  const covered = useCovered();
  const seen = useRef(value);
  if (!covered) seen.current = value;
  return seen.current;
}
