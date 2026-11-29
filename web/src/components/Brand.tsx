import { isRtl } from '../i18n';
import { COLORS } from './ui';

/**
 * The app's name as a logo: "Masrof" + a green "y" in English, "مصروف" + a green "ي" in Arabic
 * (the final letter is "my": مصروفي = "my spending"). Same two-tone idea as the old logo.
 */
/**
 * The Masrofy mark (2.4.2, owner's new icon): a wallet with a rising arrow, in the brand colour. Same paths as
 * scripts/mark.mjs (app icons) and web/public/icon.svg. Decorative next to the wordmark.
 */
export const MARK = [
  'M338.77,70.58l217.36-1.95c.33-9.02.04-34.31-17.49-56.4-.06-.08-.13-.16-.19-.24-8.77-10.96-23.77-14.81-36.91-9.86-51.65,19.49-116.53,40.2-164.51,59.36-4.82,1.92-3.44,9.09,1.75,9.09Z',
  'M559,189.51v36.46c0,14.78,11.99,26.77,26.77,26.77h41.71c.86,0,1.69-.04,2.52-.11v7.5c0,44.89-36.37,81.28-81.26,81.28h-171.92c-17.76,0-34.32-5.09-48.32-13.9l99.29-99.29c1.26-1.26,3.29-1.26,4.55,0l23.3,23.3c1.26,1.26,3.29,1.26,4.55,0l63.39-63.41c1.26-1.26,3.29-1.26,4.55-.02l7.23,7.19c3.34,3.31,9.04,1.53,9.92-3.09l5.95-31.73,3.92-20.89c.77-4.08-2.82-7.66-6.9-6.85l-16.2,3.15-36.35,7.08c-4.62.92-6.35,6.63-3.02,9.96l8.92,8.86c1.26,1.26,1.28,3.29.02,4.55l-41.44,41.44c-1.26,1.26-3.29,1.26-4.55,0l-23.3-23.3c-1.26-1.26-3.29-1.26-4.55,0l-122.37,122.37c-12.26-15.5-19.58-35.11-19.58-56.41v-120.92c0-28.08,22.76-50.84,50.84-50.84h212.05c44.89,0,81.26,36.39,81.26,81.28v2.93c-.83-.07-1.67-.11-2.52-.11h-41.71c-14.78,0-26.77,11.97-26.77,26.75Z',
  'M624.17,169.93h-35.07c-12.43,0-22.51,10.06-22.51,22.49v30.66c0,12.43,10.08,22.51,22.51,22.51h35.07c12.43,0,22.51-10.08,22.51-22.51v-30.66c0-12.43-10.08-22.49-22.51-22.49ZM606.62,220.93c-6.78,0-12.3-5.49-12.3-12.3s5.51-12.32,12.3-12.32,12.32,5.51,12.32,12.32-5.51,12.3-12.32,12.3Z',
];
export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="285.83 -9.72 360.85 360.85" aria-hidden="true" focusable="false">
      <g fill="var(--accent-text)">
        {MARK.map((d) => (
          <path key={d.slice(0, 12)} d={d} />
        ))}
      </g>
    </svg>
  );
}

export default function Brand({ accent = COLORS.accent, className }: { accent?: string; className?: string }) {
  return isRtl() ? (
    <span dir="rtl" lang="ar" className={className}>
      مصروف<span style={{ color: accent }}>ي</span>
    </span>
  ) : (
    <span dir="ltr" className={className}>
      Masrof<span style={{ color: accent }}>y</span>
    </span>
  );
}
