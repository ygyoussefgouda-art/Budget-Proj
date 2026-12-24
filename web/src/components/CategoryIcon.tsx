import {
  Baby,
  BookOpen,
  Bus,
  Car,
  Check,
  Clapperboard,
  Coffee,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  PawPrint,
  Plane,
  Shirt,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  Utensils,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { t } from '../i18n';
import { useAppOptional } from '../state';
import { currentLook, THEME_TONES } from '../theme';
import { tint } from './ui';

/** Same keys as CATEGORY_ICONS / CATEGORY_COLORS in server/src/validation.ts. */
export const CATEGORY_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  food: { icon: Utensils, label: 'Food' },
  coffee: { icon: Coffee, label: 'Coffee' },
  groceries: { icon: ShoppingCart, label: 'Groceries' },
  transport: { icon: Bus, label: 'Transport' },
  car: { icon: Car, label: 'Car' },
  fuel: { icon: Fuel, label: 'Fuel' },
  home: { icon: House, label: 'House' },
  bills: { icon: Zap, label: 'Bills' },
  phone: { icon: Smartphone, label: 'Phone' },
  internet: { icon: Wifi, label: 'Internet' },
  uni: { icon: GraduationCap, label: 'Uni' },
  books: { icon: BookOpen, label: 'Books' },
  health: { icon: HeartPulse, label: 'Health' },
  clothes: { icon: Shirt, label: 'Clothes' },
  gifts: { icon: Gift, label: 'Gifts' },
  games: { icon: Gamepad2, label: 'Games' },
  movies: { icon: Clapperboard, label: 'Going out' },
  travel: { icon: Plane, label: 'Travel' },
  sport: { icon: Dumbbell, label: 'Sport' },
  kids: { icon: Baby, label: 'Kids' },
  pets: { icon: PawPrint, label: 'Pets' },
  beauty: { icon: Sparkles, label: 'Beauty' },
  repairs: { icon: Wrench, label: 'Repairs' },
  other: { icon: Tag, label: 'Other' },
};

/**
 * The saved colour keys (validated on the server). 4.1.4 (owner picked "tidier category picker"): a chosen colour is
 * no longer a fixed bright hue but one of the theme's own tones, so it always fits and changes with the theme. Each
 * key is a place in THEME_TONES; "gray" (no longer offered) shares the last tone. The keys keep their old names.
 */
export const CATEGORY_COLORS: Record<string, { tone: number }> = {
  green: { tone: 0 },
  gold: { tone: 1 },
  red: { tone: 2 },
  blue: { tone: 3 },
  purple: { tone: 4 },
  teal: { tone: 5 },
  pink: { tone: 6 },
  gray: { tone: 6 },
};
/** The colours offered in the picker, in tone order. */
const PICKABLE = ['green', 'gold', 'red', 'blue', 'purple', 'teal', 'pink'];

export interface CategoryLook {
  id?: number;
  name?: string | null;
  icon?: string | null;
  color?: string | null;
}

/**
 * Categories without a colour of their own get one of these tones (in list order, so the first seven differ).
 * 2.8.1 (owner: "Tonal pairs"): muted tones at the sage's lightness, from the Racing Green accent pairs, each with
 * its own deep ink (all ≥ 7:1), replacing the bright lime-era pastels.
 */
// 3.5.0: the tones follow the theme (owner: "the icons should match every theme"); Racing Green keeps these.
const tones = () => THEME_TONES[currentLook()];
const pastels = () => tones().map((x) => x.hex);
const inkFor = (hex: string) => tones().find((x) => x.hex === hex)?.ink ?? '#0d1a14';
const pastelFor = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const list = pastels();
  return list[h % list.length];
};

/**
 * 2.4.0 (critique: 4 of 6 starter categories got the same blue from the name hash, and Home's legend used yet
 * another order): ONE colour per category, used everywhere (list badges, Home legend, the Reports ring).
 * Its own colour when set; otherwise the pastel for its place in the list, so the first seven always differ.
 */
export function categoryColor(cat: CategoryLook | undefined, cats: CategoryLook[] = []): { hex: string; pastel: boolean } {
  const key = cat?.color ? CATEGORY_COLORS[cat.color] : undefined;
  if (key) {
    const list = pastels();
    return { hex: list[key.tone % list.length], pastel: true };
  }
  const i = cats.findIndex((c) => (cat?.id !== undefined ? c.id === cat.id : c.name === cat?.name));
  const list = pastels();
  return { hex: i >= 0 ? list[i % list.length] : pastelFor(cat?.name ?? '?'), pastel: true };
}

/** The colour of one category of the signed-in account (by id or name), for dots and charts. */
export function useCategoryColor() {
  const cats = useAppOptional()?.data?.categories ?? [];
  return (cat: CategoryLook | undefined) => categoryColor(cat, cats).hex;
}

/** 5.6.2: the ledger's small mark: the icon you picked for the category, in its colour, or a plain dot when it has none. */
export function CatMark({ cat }: { cat: CategoryLook }) {
  const tone = useCategoryColor()(cat);
  const Icon = cat.icon ? CATEGORY_ICONS[cat.icon]?.icon : undefined;
  if (!Icon) return <i className="cat-dot" style={{ background: tone }} aria-hidden="true" />;
  return (
    <span className="cat-mark" style={{ color: inkFor(tone), background: tone }} aria-hidden="true">
      <Icon size={13} />
    </span>
  );
}

/** The round badge: the category's icon in its colour, or (no colour set) a pastel circle. */
export function CategoryIcon({ cat, fallbackColor, size = 18 }: { cat: CategoryLook | undefined; fallbackColor: string; size?: number }) {
  const cats = useAppOptional()?.data?.categories ?? [];
  const Icon = cat?.icon ? CATEGORY_ICONS[cat.icon]?.icon : undefined;
  const glyph = Icon ? <Icon size={size} /> : (cat?.name ?? '?').slice(0, 1).toUpperCase();
  const tone = cat?.name || cat?.color ? categoryColor(cat, cats) : null;
  if (tone?.pastel) {
    return (
      <span className="avatar is-pastel" style={{ color: inkFor(tone.hex), background: tone.hex }} aria-hidden="true">
        {glyph}
      </span>
    );
  }
  const own = tone?.hex;
  const color = own || fallbackColor;
  return (
    <span className="avatar" style={{ color, background: tint(color, 16) }} aria-hidden="true">
      {glyph}
    </span>
  );
}

/**
 * Icon and colour picker for the category form. `null` = none (first letter, default colour).
 * 4.1.4: a live preview of the category as it shows in lists, colours as tiles from the theme's tones (Auto = the
 * tone for its place in the list), and the chosen icon filled with the chosen colour.
 */
export function CategoryLookPicker({
  icon,
  color,
  onIcon,
  onColor,
  name = '',
  id,
}: {
  icon: string | null;
  color: string | null;
  onIcon: (v: string | null) => void;
  onColor: (v: string | null) => void;
  /** For the preview: the name typed so far, and the category's id (an existing one keeps its place in the list). */
  name?: string;
  id?: number;
}) {
  const cats = useAppOptional()?.data?.categories ?? [];
  const label = name.trim() || t('New category');
  // A new category goes to the end of the list, so Auto gives it the tone for that place.
  const look: CategoryLook = { id: id ?? -1, name: label, icon, color };
  const tone = categoryColor(look, id ? cats : [...cats, look]).hex;
  const Glyph = icon ? CATEGORY_ICONS[icon]?.icon : undefined;
  return (
    <div className="field">
      <span className="field-label">{t('How it looks')}</span>
      <div className="look-preview" aria-hidden="true">
        <span className="avatar is-pastel" style={{ color: inkFor(tone), background: tone }}>
          {Glyph ? <Glyph size={18} /> : label.slice(0, 1).toUpperCase()}
        </span>
        <span className="grow">
          <span className="txn-title ellipsis block">{label}</span>
          <span className="tiny mute">{t('Today')}</span>
        </span>
      </div>
      <span className="field-label">{t('Colour')}</span>
      <div className="look-tones" role="radiogroup" aria-label={t('Colour')}>
        <button type="button" role="radio" aria-checked={color === null} className={`look-tone auto ${color === null ? 'on' : ''}`} onClick={() => onColor(null)}>
          {t('Auto')}
        </button>
        {PICKABLE.map((key, i) => {
          const list = pastels();
          const hex = list[CATEGORY_COLORS[key].tone % list.length];
          const on = color === key || (key === 'pink' && color === 'gray');
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t('Colour {n}', { n: i + 1 })}
              className={`look-tone ${on ? 'on' : ''}`}
              style={{ background: hex, color: inkFor(hex) }}
              onClick={() => onColor(key)}
            >
              {on && <Check size={16} strokeWidth={3} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <span className="field-label">{t('Icon')}</span>
      <div className="look-grid" role="radiogroup" aria-label={t('Icon')}>
        <button type="button" role="radio" aria-checked={icon === null} className={`look-btn ${icon === null ? 'on' : ''}`} onClick={() => onIcon(null)} title={t('No icon')}>
          <span className="tiny">Aa</span>
        </button>
        {Object.entries(CATEGORY_ICONS).map(([key, { icon: Icon, label }]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={icon === key}
            aria-label={t(label)}
            title={t(label)}
            className={`look-btn ${icon === key ? 'on' : ''}`}
            style={icon === key ? { color: inkFor(tone), background: tone, borderColor: tone } : undefined}
            onClick={() => onIcon(key)}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}
