/**
 * 3.12.0 (owner: "animate some stuff to make the app look pro"; chose page switches, charts drawing in, sheets
 * closing smoothly and list rows arriving/leaving, all "quiet and quick"). Small shared motion helpers.
 * Every helper is a no-op or an opacity-only fade with reduced motion. Nothing here hides content by default:
 * if an animation never runs, the page simply shows its final state.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The one confident arrival curve used across the app's motion. */
const EASE_OUT = 'cubic-bezier(.16, 1, .3, 1)';
/** Exits accelerate away, and are faster than entrances. */
const EASE_IN = 'cubic-bezier(.4, 0, 1, 1)';

const canAnimate = (el: Element | null): el is HTMLElement => !!el && typeof (el as HTMLElement).animate === 'function';

/**
 * A sheet or dialog that React has just removed: put its last frame back for a moment and let it leave
 * (the sheet slides down, a centred dialog shrinks a little, the dim fades). It is inert and hidden from
 * screen readers while it goes, and taps pass through it. Call from a layout-effect cleanup with the
 * backdrop element; it waits a microtask so React has finished removing it.
 */
export function leaveLayer(backdrop: HTMLElement) {
  queueMicrotask(() => {
    if (backdrop.isConnected || !canAnimate(backdrop)) return;
    const reduced = reducedMotion();
    backdrop.classList.add('is-leaving'); // stops the entrance animation from replaying on re-insert
    backdrop.setAttribute('inert', '');
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.style.pointerEvents = 'none'; // a tap right after closing reaches the page underneath
    // No longer "a sheet is open": pull-to-refresh and Android's back button check for [aria-modal="true"].
    for (const el of [backdrop, ...backdrop.querySelectorAll('[aria-modal]')]) el.removeAttribute('aria-modal');
    document.body.appendChild(backdrop);
    const opts: KeyframeAnimationOptions = { duration: reduced ? 120 : 180, easing: EASE_IN, fill: 'forwards' };
    const panel = backdrop.firstElementChild;
    // Only the dim fades, and the panel itself moves
    // (a bottom sheet stays solid while it slides away; a centred dialog fades as it shrinks a touch).
    // (Reduced motion: the panel goes at once and only the dim fades, so two screens of text never overlap.)
    if (reduced && panel instanceof HTMLElement) panel.style.visibility = 'hidden';
    const fade = backdrop.animate([{ backgroundColor: getComputedStyle(backdrop).backgroundColor }, { backgroundColor: 'rgba(0, 0, 0, 0)' }], opts);
    if (!reduced && canAnimate(panel)) {
      const from = getComputedStyle(panel).transform;
      const start = from && from !== 'none' ? from : 'translateY(0)';
      panel.animate(
        backdrop.classList.contains('center')
          ? [{ transform: start, opacity: 1 }, { transform: 'scale(.97)', opacity: 0 }]
          : [{ transform: start }, { transform: 'translateY(100%)' }],
        opts,
      );
    }
    let gone = false;
    const done = () => {
      if (gone) return;
      gone = true;
      backdrop.remove();
    };
    fade.finished.then(done, done);
    setTimeout(done, 1000); // never leave a ghost behind, whatever happens to the animation
  });
}

/** Lets a layer (sheet or dialog) leave smoothly when it closes or unmounts. */
export function useLeaveLayer(ref: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    return () => {
      if (el) leaveLayer(el);
    };
  }, [open, ref]);
}

/**
 * A new page (a tab, or a page from More) fades in with a short 6px rise. `top` rather than a transform, so
 * the floating Add button inside the page stays pinned to the screen while it happens. Not on first load:
 * the loading screen has its own hand-over.
 */
export function usePageEnter(ref: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = ref.current;
    if (!canAnimate(el)) return;
    const reduced = reducedMotion();
    el.style.position = 'relative';
    const a = el.animate(
      reduced ? [{ opacity: 0.4 }, { opacity: 1 }] : [{ opacity: 0.4, top: '6px' }, { opacity: 1, top: '0px' }],
      { duration: reduced ? 140 : 220, easing: EASE_OUT },
    );
    const clear = () => {
      el.style.position = '';
    };
    a.finished.then(clear, clear);
    return () => a.cancel();
  }, [pathname, ref]);
}

/**
 * 4.1.2 (owner: "animate stuff so everything can be smooth"). A change that repaints the whole screen (theme,
 * light/dark, language) cross-fades over ~0.3 s instead of snapping, where the browser can (View Transitions).
 * React state set inside `update` is flushed at once so the new screen is the one faded to. Without support, or
 * with reduced motion, `update` just runs.
 */
export function crossfade(update: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (typeof d.startViewTransition !== 'function' || reducedMotion()) {
    update();
    return;
  }
  d.startViewTransition(() => flushSync(update));
}

/**
 * 4.1.2: when `key` (a month, "YYYY-MM") moves on, everything after `ref` in its page slides in from the side
 * the month came from (later months from the end side, mirrored in Arabic) while it fades up from 30%. `key` is
 * undefined while the new month is still loading, so the slide starts when its numbers are there. Anything
 * holding the floating Add button only fades (a transform would carry the button along).
 */
export function useSlideOnChange(ref: RefObject<HTMLElement | null>, key: string | undefined) {
  const last = useRef(key);
  useLayoutEffect(() => {
    if (key === undefined) return;
    const prev = last.current;
    last.current = key;
    if (prev === undefined || prev === key) return;
    const anchor = ref.current;
    const page = anchor?.parentElement;
    if (!anchor || !page) return;
    const reduced = reducedMotion();
    const rtl = document.documentElement.dir === 'rtl';
    const dx = (key > prev ? 1 : -1) * (rtl ? -1 : 1) * 18;
    let after = false;
    for (const el of page.children) {
      if (el === anchor) {
        after = true;
        continue;
      }
      if (!after || !canAnimate(el)) continue;
      const fadeOnly = reduced || !!el.querySelector('.fab') || el.classList.contains('fab');
      el.animate(
        fadeOnly ? [{ opacity: 0.5 }, { opacity: 1 }] : [{ opacity: 0.3, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }],
        { duration: reduced ? 140 : 260, easing: EASE_OUT },
      );
    }
  }, [key, ref]);
}

/**
 * Rows marked `data-motion-key` inside `ref`: a new one slides in with a brief soft highlight, a removed one
 * folds away, and the rows around them glide to their new places (FLIP). Only for small changes (an add, a
 * delete, an undo) within the same list; a new filter, month or search (`resetKey`) just shows the new list.
 */
export function useListMotion(ref: RefObject<HTMLElement | null>, resetKey: string) {
  const prev = useRef<{ key: string; rows: Map<string, { el: HTMLElement; parent: HTMLElement | null; top: number; left: number; width: number; height: number }> } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) {
      prev.current = null;
      return;
    }
    const box = root.getBoundingClientRect();
    const rows = new Map<string, { el: HTMLElement; parent: HTMLElement | null; top: number; left: number; width: number; height: number }>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-motion-key]')) {
      if (el.classList.contains('is-leaving')) continue;
      const r = el.getBoundingClientRect();
      rows.set(el.dataset.motionKey!, { el, parent: el.parentElement, top: r.top - box.top, left: r.left - box.left, width: r.width, height: r.height });
    }
    const before = prev.current;
    prev.current = { key: resetKey, rows };
    if (!before || before.key !== resetKey || reducedMotion()) return;
    const added = [...rows.keys()].filter((k) => !before.rows.has(k));
    const removed = [...before.rows.keys()].filter((k) => !rows.has(k));
    if (!added.length && !removed.length) return;
    if (added.length > 4 || removed.length > 4) return; // a different list, not an edit of this one

    for (const k of removed) {
      const old = before.rows.get(k)!;
      const el = old.el;
      if (el.isConnected || !canAnimate(el)) continue;
      el.classList.add('is-leaving');
      el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'absolute', top: `${old.top}px`, left: `${old.left}px`, width: `${old.width}px`, margin: '0', zIndex: '0', pointerEvents: 'none' });
      // Back in its own list when that is still there, so it keeps the list's row styling while it goes; first
      // in the list, so it paints under the rows that slide up over its place.
      const host = old.parent?.isConnected && root.contains(old.parent) ? old.parent : root;
      host.insertBefore(el, host.firstChild);
      // Gone fast (80 ms) so no sliver of it shows while the rows below glide over its place.
      const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, easing: EASE_IN, fill: 'forwards' });
      const done = () => el.remove();
      a.finished.then(done, done);
    }
    // A row added from a sheet lands after the sheet has slid out of the way, so the arrival is seen.
    const wait = document.querySelector('.backdrop.is-leaving') ? 170 : 0;
    for (const [k, now] of rows) {
      const was = before.rows.get(k);
      if (!was) {
        now.el.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: wait, easing: EASE_OUT, fill: 'backwards' });
        now.el.style.setProperty('--arrive-delay', `${wait}ms`);
        now.el.classList.remove('row-arrived');
        void now.el.offsetWidth; // restart the highlight if the same row arrives again (an undo)
        now.el.classList.add('row-arrived');
        continue;
      }
      const dy = was.top - now.top;
      if (Math.abs(dy) > 0.5) {
        now.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE_OUT });
      }
    }
  });
}
