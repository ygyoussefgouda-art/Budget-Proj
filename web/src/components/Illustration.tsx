/**
 * 2.0.0: small line illustrations (Coinpay-style, drawn as inline SVG: no image files, no glow).
 * Strokes use the text colour, accents the brand colour, so they follow light/dark mode. Decorative only.
 * 4.1.4 (owner picked "empty lists in each theme's world"): the receipt (empty expense lists) is drawn in each theme's
 * own world. All six scenes are in the SVG; styles.css shows the one for the theme in use, so a theme switch needs no
 * re-render. Racing Green: a finish flag · Aubergine Ink: an ink bottle · Graphite: taped to concrete ·
 * Espresso: a cup · Denim: a back pocket · Sea Glass: a bottle on waves.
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
      <g className="scene scene-aubergine">
        <g {...STROKE}>
          <Receipt dx={-24} />
          <path d="M112 104V82a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v22zM122 74v-8h16v8M14 104h132" />
        </g>
        <g fill="var(--accent-text)">
          <path d="M115 92h30v9h-30z" opacity=".85" />
          <path d="M130 22c6 8 9 13 9 17a9 9 0 0 1-18 0c0-4 3-9 9-17z" />
          <circle cx="64" cy="84" r="4" />
        </g>
      </g>
      <g className="scene scene-graphite">
        <g fill="var(--mute)" opacity=".5">
          {[[20, 30], [140, 22], [132, 70], [28, 78], [148, 92], [12, 56]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />)}
        </g>
        <g {...STROKE}>
          <Receipt />
          <path d="M14 104h132" />
        </g>
        <g fill="var(--accent-text)">
          <path d="M38 14l26-6 3 12-26 6z" />
          <path d="M96 8l26 6-3 12-26-6z" />
        </g>
      </g>
      <g className="scene scene-espresso">
        <g {...STROKE}>
          <Receipt dx={-24} />
          <path d="M104 72h34v14a16 16 0 0 1-16 16h-2a16 16 0 0 1-16-16zM138 76h4a7 7 0 0 1 0 14h-4M96 104h52M14 104h70" />
        </g>
        <path {...INK} d="M114 62c-5-7 5-11 0-18M127 62c-5-7 5-11 0-18" />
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
