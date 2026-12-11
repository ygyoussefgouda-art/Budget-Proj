/**
 * 2.0.0: small line illustrations (Coinpay-style, drawn as inline SVG: no image files, no glow).
 * Strokes use the text colour, accents the brand colour, so they follow light/dark mode. Decorative only.
 * 4.1.4 (owner picked "empty lists in each theme's world"): the receipt (empty expense lists) is drawn in each theme's
 * own world. All five scenes are in the SVG; styles.css shows the one for the theme in use, so a theme switch needs no
 * re-render. Racing Green: a finish flag · Saffron: a saffron crocus · Crimson: a rose ·
 * Denim: a back pocket · Cobalt: a bottle on waves. (Espresso's cup went with the theme in 5.0.7.)
 */
type Scene = 'wallet' | 'receipt' | 'goal';

const STROKE = { fill: 'none', stroke: 'var(--mute)', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const INK = { fill: 'none', stroke: 'var(--accent-text)', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** The receipt, moved sideways by `dx` to leave room for the scene's object. */
function Receipt({ dx = 0 }: { dx?: number }) {
  return (
    <g transform={dx ? `translate(${dx} 0)` : undefined}>
      <path d="M50 14h60v88l-10-7-10 7-10-7-10 7-10-7-10 7z" />
      <path d="M62 34h36M62 48h36M62 62h22" />
    </g>
  );
}

function ThemedReceipts() {
  return (
    <>
      <g className="scene scene-racing-green">
        <g {...STROKE}>
          <Receipt dx={-22} />
          <path d="M120 104V30M14 104h132M120 30h30v24h-30" />
        </g>
        <g fill="var(--accent-text)">
          {[0, 1, 2, 3].map((r) =>
            [0, 1].map((c) => <rect key={`${r}${c}`} x={120 + c * 15 + (r % 2) * 7.5} y={30 + r * 6} width={7.5} height={6} />),
          )}
        </g>
      </g>
      <g className="scene scene-saffron">
        <g {...STROKE}>
          <Receipt dx={-22} />
          {/* a saffron crocus: its stem and two grass-thin leaves next to the receipt */}
          <path d="M126 104V64M126 104c-3-14-9-22-17-27M126 104c3-12 8-19 15-23M14 104h132" />
        </g>
        {/* the three threads the spice comes from, rising out of the bloom (drawn first, so the cup covers their base) */}
        <path d="M126 52l-9-30M126 52V17M126 52l9-30" {...STROKE} strokeWidth="2.5" />
        {/* the bloom: a saffron-coloured cup */}
        <path d="M126 68c-10 0-15-10-15-22 0-6 2-11 5-14 3 5 6 8 10 9 4-1 7-4 10-9 3 3 5 8 5 14 0 12-5 22-15 22z" fill="var(--accent-text)" />
      </g>
      <g className="scene scene-crimson">
        <g {...STROKE}>
          <Receipt dx={-22} />
          {/* a rose's stem and leaf next to the receipt */}
          <path d="M126 104V54M126 84c-10-2-16-8-16-16 9 0 15 6 16 16zM14 104h132" />
        </g>
        {/* the bloom: a rose-coloured cup with a spiral of petals */}
        <circle cx="126" cy="40" r="15" fill="var(--accent-text)" />
        <path d="M126 40c0-4 5-5 6-1s-4 9-9 7-6-10 1-13 14 2 13 10" fill="none" stroke="var(--empty-bg, var(--bg))" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <g className="scene scene-denim">
        <g {...STROKE}>
          <path d="M66 6h40v40H66zM74 18h24M74 28h16" />
        </g>
        {/* the pocket covers the receipt's lower half, so it is filled with the surface behind it */}
        <path d="M30 36h100v40c0 16-22 30-50 34-28-4-50-18-50-34z" fill="var(--empty-bg, var(--bg))" stroke="var(--mute)" strokeWidth="3" strokeLinejoin="round" />
        <path {...INK} strokeWidth="2.5" strokeDasharray="5 6" d="M38 44h84v30c0 12-18 24-42 28-24-4-42-16-42-28z" />
        <circle cx="80" cy="36" r="5" fill="var(--accent-text)" />
      </g>
      <g className="scene scene-sea-glass">
        <g {...STROKE}>
          <g transform="rotate(-14 80 60)">
            <rect x="34" y="44" width="80" height="34" rx="14" />
            <path d="M114 54h14a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-14M52 54h44M52 68h30" />
          </g>
        </g>
        <path {...INK} d="M8 102c10-8 20-8 30 0s20 8 30 0 20-8 30 0 20 8 30 0 14-6 24 0" />
        <circle cx="136" cy="30" r="7" fill="var(--accent-text)" />
      </g>
    </>
  );
}

export default function Illustration({ name, size = 132 }: { name: Scene; size?: number }) {
  return (
    <svg className="illustration" width={size} height={size * 0.75} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      {name === 'receipt' ? (
        <ThemedReceipts />
      ) : (
        <>
          <g {...STROKE}>
            {name === 'wallet' && (
              <>
                <path d="M30 42h86a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V42z" />
                <path d="M30 42l58-22a6 6 0 0 1 8 4l6 18" />
                <path d="M124 62h-22a8 8 0 0 0 0 16h22" />
                <path d="M12 104h136" />
              </>
            )}
            {name === 'goal' && (
              <>
                <circle cx="80" cy="58" r="38" />
                <circle cx="80" cy="58" r="24" />
                <path d="M80 58l34-34M106 24h8v8" />
                <path d="M14 108h132" />
              </>
            )}
          </g>
          {/* brand-colour accents: coins */}
          <g fill="var(--accent-text)">
            {name === 'wallet' && (
              <>
                <circle cx="108" cy="70" r="5" />
                <circle cx="132" cy="26" r="9" />
                <circle cx="146" cy="44" r="5" />
              </>
            )}
            {name === 'goal' && <circle cx="80" cy="58" r="9" />}
          </g>
        </>
      )}
    </svg>
  );
}
