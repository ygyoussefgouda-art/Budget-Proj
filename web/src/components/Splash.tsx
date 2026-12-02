import { useEffect, useState } from 'react';
import { t } from '../i18n';
import Brand, { MARK as BOOT_MARK } from './Brand';

/**
 * 2.7.0 (owner's pick "Arrow draws up"): the app icon, drawn inline so its rising arrow can draw itself in.
 * The arrow is a cut-out in the wallet; a strip in the wallet's ink covers it and retracts from the tail to
 * the tip (styles.css, `.boot-arrow-cover`). index.html paints the same SVG before the app loads; this copy
 * starts its animation "already running" for as long as the page has been open, so it continues instead of
 * restarting when React takes over. With reduced motion the arrow is simply there.
 */
const BOOT_ARROW =
  '328.5,327.5 427.8,228.2 432.3,228.2 455.6,251.5 460.2,251.5 523.6,188.1 528.1,188.1 535.4,195.3 545.3,192.2 551.2,160.5 555.2,139.6 548.3,132.7 532.1,135.9 495.7,143 492.7,152.9 501.6,161.8 501.6,166.3 460.2,207.8 455.6,207.8 432.3,184.5 427.8,184.5 305.4,306.8';

function BootMark() {
  const since = typeof performance !== 'undefined' ? Math.round(performance.now()) : 0;
  return (
    <svg className="boot-logo" viewBox="0 0 512 512" width={80} height={80} aria-hidden="true" focusable="false">
      <rect className="boot-tile" width="512" height="512" rx="112" fill="#004225" />
      <svg x="97" y="105.56" width="318" height="300.87" viewBox="285.83 0 360.85 341.41">
        <defs>
          {/* The arrow's outline plus the wallet itself: the cover only paints inside the mark, and its edges fall
              on the dark wallet, so no hairline shows around the arrow while it is covered */}
          <mask id="boot-wallet" maskUnits="userSpaceOnUse" x="280" y="0" width="372" height="345">
            {/* the arrow grown by 2 units (stroke) so its anti-aliased edge leaves no seam */}
            <polygon points={BOOT_ARROW} fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
            <path d={BOOT_MARK[1]} fill="#fff" />
          </mask>
        </defs>
        <g className="boot-art" fill="#8FB59C">
          {BOOT_MARK.map((d) => (
            <path key={d.slice(0, 12)} d={d} />
          ))}
        </g>
        <polyline
          className="boot-arrow-cover"
          mask="url(#boot-wallet)"
          points="300,334 430,206 458,230 513,176 566,124"
          pathLength={1}
          style={{ animationDelay: `${180 - since}ms` }}
        />
      </svg>
    </svg>
  );
}

/**
 * Logo, name, tagline and a thin loading line (same markup as the copy in index.html). After 3.6.9 (owner picked
 * splash "B · Theme tile"): the tile and the line take the theme's colours (--mark-band / --mark-soft), not always green.
 */
function BootContent() {
  return (
    <>
      <BootMark />
      <div className="boot-name">
        <Brand />
      </div>
      <p className="boot-tagline">{t('See where every pound goes')}</p>
      <div className="boot-bar">
        <i />
      </div>
    </>
  );
}

/**
 * Full-screen loading screen (app start, signing in, loading your data), or an error with "Try again".
 * index.html draws the same screen before the app's code has loaded, so there is no blank flash.
 * `label` is read out by screen readers only.
 */
export default function Splash({ text, retry, label }: { text?: string; retry?: () => void; label?: string }) {
  if (text) {
    return (
      <div className="splash">
        <p>{text}</p>
        {retry && (
          <button className="btn primary" onClick={retry}>
            {t('Try again')}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="splash boot" role="status" aria-live="polite">
      <div className="boot-inner" aria-hidden="true">
        <BootContent />
      </div>
      <span className="sr-only">{label ?? t('Loading')}</span>
    </div>
  );
}

/** Shown once when the app appears: the loading screen fades out over Home. Clicks go straight through. */
export function SplashExit() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), 500);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <div className="splash boot boot-exit" aria-hidden="true">
      <div className="boot-inner">
        <BootContent />
      </div>
    </div>
  );
}
