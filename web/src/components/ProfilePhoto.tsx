/**
 * 3.11 profile pictures (owner: "add the ability to add profile pics"; framing: drag and zoom).
 * Pick a photo, move and zoom it inside a round frame, save. The crop is drawn into a small square here,
 * so only a few dozen KB go to the server. No library: pointer events, one canvas.
 */
import { ImagePlus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, uploadAvatar } from '../api';
import { t } from '../i18n';
import type { User } from '../state';
import { Avatar } from './Avatar';
import { useOverlay } from './Overlays';

/** Side of the saved square, in pixels (crisp at 3x for the largest circle the app draws). */
const OUT = 384;
const MAX_ZOOM = 4;

interface Pic { img: HTMLImageElement; w: number; h: number; url: string }
interface View { zoom: number; x: number; y: number } // x, y: the photo's centre from the frame's centre, in screen px

export function ProfilePhoto({ user, onDone }: { user: User; onDone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const file = useRef<HTMLInputElement>(null);
  const [pic, setPic] = useState<Pic | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => () => {
    if (pic) URL.revokeObjectURL(pic.url);
  }, [pic]);

  const setAvatar = (avatarUrl: string | null) => qc.setQueryData<{ user: User } | null>(['me'], (d) => (d ? { user: { ...d.user, avatarUrl } } : d));

  const choose = (f: File | undefined) => {
    setErr('');
    if (!f) return;
    if (!f.type.startsWith('image/')) return setErr(t('Choose a photo (JPEG, PNG or WebP).'));
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => setPic({ img, w: img.naturalWidth, h: img.naturalHeight, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErr(t('This photo could not be opened. Try a JPEG or PNG.'));
    };
    img.src = url;
  };

  const save = async (blob: Blob) => {
    setBusy(true);
    try {
      setAvatar(await uploadAvatar(blob));
      toast(t('Profile picture saved.'));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api('/me/avatar', 'DELETE');
      setAvatar(null);
      toast(t('Profile picture removed.'));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="profile-photo">
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => (choose(e.target.files?.[0]), (e.target.value = ''))} />
      {pic ? (
        <Cropper pic={pic} busy={busy} onCancel={() => setPic(null)} onSave={save} />
      ) : (
        <>
          <Avatar name={user.username} url={user.avatarUrl} className="profile-photo-big" />
          <p className="small mute center">{t('Your friends and the people in your groups see it. Nobody else can.')}</p>
          <button type="button" className="btn primary block" disabled={busy} onClick={() => file.current?.click()}>
            <ImagePlus size={18} aria-hidden="true" /> {user.avatarUrl ? t('Choose a new photo') : t('Choose a photo')}
          </button>
          {user.avatarUrl && (
            <button type="button" className="btn text block danger-text" disabled={busy} onClick={remove}>
              <Trash2 size={16} aria-hidden="true" /> {t('Remove picture')}
            </button>
          )}
        </>
      )}
      {err && (
        <p className="form-error" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

function Cropper({ pic, busy, onCancel, onSave }: { pic: Pic; busy: boolean; onCancel: () => void; onSave: (b: Blob) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(280); // the frame's side on screen
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setSize(el.clientWidth || 280);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Scale that makes the photo just cover the frame, times the zoom. */
  const scaleFor = (zoom: number) => Math.max(size / pic.w, size / pic.h) * zoom;
  /** Keeps the frame covered: the photo's edges never come inside the circle's square. */
  const clamp = (v: View): View => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
    const s = scaleFor(zoom);
    const mx = Math.max(0, (pic.w * s - size) / 2);
    const my = Math.max(0, (pic.h * s - size) / 2);
    return { zoom, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
  };
  const update = (f: (v: View) => View) => setView((v) => clamp(f(v)));
  // A new frame size (rotation, resize) re-clamps the current view
  useEffect(() => setView((v) => clamp(v)), [size]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomTo = (zoom: number) =>
    update((v) => {
      // Zoom around the frame's centre: the point under the centre stays there
      const k = scaleFor(Math.min(MAX_ZOOM, Math.max(1, zoom))) / scaleFor(v.zoom);
      return { zoom, x: v.x * k, y: v.y * k };
    });

  const down = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  };
  const move = (e: PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, pinch.current.dist));
    } else {
      update((v) => ({ ...v, x: v.x + now.x - prev.x, y: v.y + now.y - prev.y }));
    }
  };
  const up = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const wheel = (e: WheelEvent) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  const key = (e: KeyboardEvent) => {
    const step = 12;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => update((v) => ({ ...v, x: v.x - step })),
      ArrowRight: () => update((v) => ({ ...v, x: v.x + step })),
      ArrowUp: () => update((v) => ({ ...v, y: v.y - step })),
      ArrowDown: () => update((v) => ({ ...v, y: v.y + step })),
      '+': () => zoomTo(view.zoom * 1.1),
      '=': () => zoomTo(view.zoom * 1.1),
      '-': () => zoomTo(view.zoom / 1.1),
    };
    if (moves[e.key]) {
      e.preventDefault();
      moves[e.key]();
    }
  };

  const save = () => {
    const s = scaleFor(view.zoom);
    const side = size / s; // the frame's side in the photo's own pixels
    const sx = pic.w / 2 - view.x / s - side / 2;
    const sy = pic.h / 2 - view.y / s - side / 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = OUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pic.img, sx, sy, side, side, 0, 0, OUT, OUT);
    // WebP where the browser can make it, else JPEG (never a large PNG of a photo)
    canvas.toBlob((webp) => {
      if (webp && webp.type === 'image/webp') return onSave(webp);
      canvas.toBlob((jpg) => jpg && onSave(jpg), 'image/jpeg', 0.88);
    }, 'image/webp', 0.86);
  };

  const s = scaleFor(view.zoom);
  return (
    <>
      <div
        ref={stage}
        className="crop-stage"
        dir="ltr"
        tabIndex={0}
        role="application"
        aria-label={t('Photo frame. Drag to move, pinch or use the slider to zoom. Arrow keys move it.')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={wheel}
        onKeyDown={key}
      >
        <img
          src={pic.url}
          alt=""
          draggable={false}
          style={{ width: pic.w * s, height: pic.h * s, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px)` }}
        />
        <span className="crop-ring" aria-hidden="true" />
      </div>
      <label className="crop-zoom">
        <ZoomOut size={18} aria-hidden="true" />
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={view.zoom}
          aria-label={t('Zoom')}
          onChange={(e) => zoomTo(Number(e.target.value))}
        />
        <ZoomIn size={18} aria-hidden="true" />
      </label>
      <div className="row gap">
        <button type="button" className="btn tonal grow" disabled={busy} onClick={onCancel}>
          {t('Back')}
        </button>
        <button type="button" className="btn primary grow" disabled={busy} onClick={save}>
          {busy ? t('Saving…') : t('Save picture')}
        </button>
      </div>
    </>
  );
}
