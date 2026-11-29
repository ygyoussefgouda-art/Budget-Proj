/**
 * 3.0.0: an image shared INTO Masrofy (InstaPay → Share → Masrofy) waits here until it's attached to a loan
 * request on the Friends page. The Android app hands it over through `BudgetNative` (see native.ts); the browser
 * never receives shares, so there it simply stays empty.
 */
import { useSyncExternalStore } from 'react';

let pending: Blob | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setSharedImage(b: Blob | null) {
  pending = b;
  emit();
}
/** Hands the waiting image over (and forgets it). */
export function takeSharedImage(): Blob | null {
  const b = pending;
  pending = null;
  emit();
  return b;
}
export function useSharedImage(): Blob | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => pending,
    () => null,
  );
}
