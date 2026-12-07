/**
 * 5.0.0 payment alerts: read one bank / InstaPay / Vodafone Cash notification or SMS into a draft. Pure and on the
 * phone: the raw text never leaves it. The parsing lives in the web app (not the APK) so a bank's new wording can be
 * fixed with a web update.
 *
 * Returns null for anything that isn't a completed payment: one-time codes, declined or failed payments, offers,
 * and balance-only messages.
 */
import { westernDigits } from './statement';

export interface ParsedAlert {
  /** Positive minor units. */
  amount: number;
  currency: string;
  direction: 'out' | 'in';
  /** The shop or person, when the text names one. */
  merchant: string;
}

const CURRENCIES: [RegExp, string][] = [
  [/\b(egp|l\.?e\.?)(?![a-z])|جنيه|جنية|ج\.?\s?م\.?(?![؀-ۿ])/i, 'EGP'],
  [/\busd\b|\$|دولار/i, 'USD'],
  [/\beur\b|€|يورو/i, 'EUR'],
  [/\bsar\b|ريال سعودي/i, 'SAR'],
  [/\baed\b|درهم/i, 'AED'],
  [/\bgbp\b|£|إسترليني|استرليني/i, 'GBP'],
];
const CUR = String.raw`(?:egp|l\.?e\.?|usd|eur|sar|aed|gbp|\$|€|£|جنيه|جنية|ج\.?\s?م\.?|دولار|يورو|ريال سعودي|درهم)`;
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;

const NOT_A_PAYMENT =
  /\b(otp|one[- ]time|verification|passcode|password|pin code|activation code)\b|كود التحقق|رمز التحقق|كلمة (السر|المرور)|الرقم السري|كود التفعيل|\b(declined|failed|unsuccessful|rejected|reversed|insufficient)\b|مرفوض|رفض|فشل|لم تتم|لم يتم|غير ناجح|غير كاف/i;
const OFFER = /\b(offer|promo|discount code|win|subscribe|cashback offer)\b|\d+\s?%|عرض|اكسب|اشترك|كود خصم/i;
const IN = /\b(received|credited|deposit(ed)?|refund(ed)?|incoming|added to your)\b|you got|تم (استلام|إضافة|اضافة|إيداع|ايداع)|استلمت|وارد|إيداع|ايداع|اضافة مبلغ|إضافة مبلغ|حوالة واردة/i;
const OUT =
  /\b(debited|debit|purchase|purchased|paid|payment|spent|sent|withdrawn|withdrawal|charged|transfer(red)?|pos)\b|تم (خصم|دفع|سداد|تحويل|سحب|ارسال|إرسال|شراء)|خصم مبلغ|عملية شراء|شراء|سحب نقدي|دفع|سداد|حوالة صادرة/i;

/** Drop "balance 1,234.00 EGP" parts so the balance is never taken for the amount. */
function withoutBalance(s: string): string {
  return s.replace(
    new RegExp(String.raw`((available|current|new|remaining)\s+)?(bal(ance)?|رصيد(ك)?(\s+(الحالي|المتاح|الجديد))?|الرصيد(\s+(الحالي|المتاح|الجديد))?)\s*(is|هو|:)?\s*${CUR}?\s*${NUM}\s*${CUR}?`, 'gi'),
    ' ',
  );
}

function toMinor(n: string): number | null {
  const [int, frac = ''] = n.replace(/,/g, '').split('.');
  const v = Number(int) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

function findAmount(s: string): { amount: number; currency: string } | null {
  const tries = [
    new RegExp(`(${CUR})\\s*${NUM}`, 'i'), // EGP 250.00
    new RegExp(`${NUM}\\s*(${CUR})`, 'i'), // 250 جنيه
    new RegExp(String.raw`(?:amount(?: of)?|مبلغ|بمبلغ|بقيمة|قيمة)\s*:?\s*${NUM}`, 'i'), // مبلغ 250
  ];
  for (const re of tries) {
    const m = s.match(re);
    if (!m) continue;
    const num = m.slice(1).find((g) => g && /^\d/.test(g));
    const curText = m.slice(1).find((g) => g && !/^\d/.test(g)) ?? '';
    const amount = num ? toMinor(num) : null;
    if (!amount) continue;
    const currency = CURRENCIES.find(([re2]) => re2.test(curText))?.[1] ?? 'EGP';
    return { amount, currency };
  }
  return null;
}

const STOP = String.raw`(?=\s+(?:(?:on|at|via|using|with|ref|reference|card)\b|(?:في|يوم|بتاريخ|بطاقة|بكارت|رقم العملية|عبر)(?=\s|$))|[.,;\n]|\s+\d{1,2}[/-]\d|$)`;
function findMerchant(s: string, direction: 'out' | 'in'): string {
  // Arabic words need a space before them (\b doesn't see Arabic letters).
  const words =
    direction === 'out'
      ? String.raw`(?:\b(?:at|to)\b|(?:^|\s)(?:لدى|لدي|عند|إلى|الى|لصالح))`
      : String.raw`(?:\b(?:from|by)\b|(?:^|\s)من)`;
  const m = s.match(new RegExp(`${words}\\s*:?\\s*([^\\n.,;]{2,60}?)${STOP}`, 'i'));
  if (!m) return '';
  return m[1]
    .replace(/\b(your|account|acct|a\/c)\b.*$/i, '')
    .replace(/(حسابك|الحساب|رقم|محفظة).*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function parseAlert(raw: string): ParsedAlert | null {
  const text = westernDigits(raw).replace(/\s+/g, ' ').trim();
  if (!text || NOT_A_PAYMENT.test(text)) return null;
  // "credit card" isn't money coming in.
  const plain = text.replace(/credit card|بطاقة (ال)?ائتمان/gi, 'card');
  const isIn = IN.test(plain);
  const isOut = OUT.test(plain);
  if (!isIn && !isOut) return null;
  if (OFFER.test(plain) && !/\b(debited|credited|received|sent|paid)\b|تم /i.test(plain)) return null;
  const found = findAmount(withoutBalance(plain));
  if (!found) return null;
  // Both words (e.g. "transfer received"): "received / credited / تم استلام" wins.
  const direction: 'out' | 'in' = isIn ? 'in' : 'out';
  return { ...found, direction, merchant: findMerchant(plain, direction) };
}
