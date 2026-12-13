import { describe, expect, it } from 'vitest';
import { normText, parseQuickEntry } from './quickEntry';

// 2026-12-13 is a Sunday.
const TODAY = '2026-12-13';
const cats = [
  { id: 1, name: 'Food' },
  { id: 2, name: 'Transport' },
  { id: 3, name: 'Eating out' },
  { id: 4, name: 'مواصلات' },
  { id: 5, name: 'أكل' },
];

describe('parseQuickEntry', () => {
  it('reads the amount and keeps the rest as the description', () => {
    expect(parseQuickEntry('250 coffee', TODAY, cats)).toEqual({ amount: 25_000, description: 'coffee', date: null, categoryId: null });
    expect(parseQuickEntry('coffee 250', TODAY, cats).amount).toBe(25_000);
    expect(parseQuickEntry('Koshary 85.5', TODAY, cats)).toMatchObject({ amount: 8_550, description: 'Koshary' });
    expect(parseQuickEntry('1,250 rent', TODAY, cats).amount).toBe(125_000);
    expect(parseQuickEntry('1.5k laptop bag', TODAY, cats)).toMatchObject({ amount: 150_000, description: 'laptop bag' });
    expect(parseQuickEntry('2k', TODAY, cats).amount).toBe(200_000);
  });

  it('reads Arabic digits and keeps the Arabic description as typed', () => {
    expect(parseQuickEntry('١٥٠ تاكسي', TODAY, cats)).toMatchObject({ amount: 15_000, description: 'تاكسي' });
    expect(parseQuickEntry('قهوة ٤٥٫٥', TODAY, cats)).toMatchObject({ amount: 4_550, description: 'قهوة' });
  });

  it('drops the currency and small edge words', () => {
    expect(parseQuickEntry('250 EGP for coffee', TODAY, cats).description).toBe('coffee');
    expect(parseQuickEntry('250egp coffee', TODAY, cats)).toMatchObject({ amount: 25_000, description: 'coffee' });
    expect(parseQuickEntry('100 جنيه عشان الغدا', TODAY, cats).description).toBe('الغدا');
  });

  it('understands day words', () => {
    expect(parseQuickEntry('60 lunch yesterday', TODAY, cats)).toMatchObject({ description: 'lunch', date: '2026-12-12' });
    expect(parseQuickEntry('60 lunch day before yesterday', TODAY, cats).date).toBe('2026-12-11');
    expect(parseQuickEntry('٦٠ غدا امبارح', TODAY, cats)).toMatchObject({ description: 'غدا', date: '2026-12-12' });
    expect(parseQuickEntry('60 اول امبارح', TODAY, cats).date).toBe('2026-12-11');
    expect(parseQuickEntry('60 lunch today', TODAY, cats).date).toBe(TODAY);
    expect(parseQuickEntry('500 gift tomorrow', TODAY, cats).date).toBe('2026-12-14');
    // Egyptian "غدا" is lunch, not tomorrow
    expect(parseQuickEntry('٨٠ غدا', TODAY, cats)).toMatchObject({ description: 'غدا', date: null });
  });

  it('a weekday is that day this week, or the last one before today', () => {
    expect(parseQuickEntry('40 coffee friday', TODAY, cats).date).toBe('2026-12-11');
    expect(parseQuickEntry('40 coffee sunday', TODAY, cats).date).toBe(TODAY);
    expect(parseQuickEntry('40 قهوة الخميس', TODAY, cats).date).toBe('2026-12-10');
  });

  it('picks a category named in the text (longest name first)', () => {
    expect(parseQuickEntry('300 transport', TODAY, cats)).toMatchObject({ categoryId: 2, description: '' });
    expect(parseQuickEntry('300 eating out with Sara', TODAY, cats)).toMatchObject({ categoryId: 3, description: 'eating out with Sara' });
    expect(parseQuickEntry('٥٠ مواصلات', TODAY, cats)).toMatchObject({ categoryId: 4, description: '' });
    expect(parseQuickEntry('٥٠ اكل', TODAY, cats).categoryId).toBe(5); // أ typed as ا
  });

  it('otherwise uses the category this text had before', () => {
    const history = [{ description: 'Uber', categoryId: 2 }, { description: 'Koshary', categoryId: 1 }];
    expect(parseQuickEntry('85 uber', TODAY, cats, history).categoryId).toBe(2);
    expect(parseQuickEntry('85 something new', TODAY, cats, history).categoryId).toBeNull();
    // a category that no longer exists is ignored
    expect(parseQuickEntry('85 gym', TODAY, cats, [{ description: 'gym', categoryId: 99 }]).categoryId).toBeNull();
  });

  it('no number: no amount, words kept', () => {
    expect(parseQuickEntry('coffee', TODAY, cats)).toEqual({ amount: null, description: 'coffee', date: null, categoryId: null });
    expect(parseQuickEntry('', TODAY, cats)).toEqual({ amount: null, description: '', date: null, categoryId: null });
    expect(parseQuickEntry('0 coffee', TODAY, cats).amount).toBeNull();
  });
});

describe('normText', () => {
  it('evens out Arabic spellings and digits', () => {
    expect(normText('  أكلة   ١٢ ')).toBe('اكله 12');
    expect(normText('مستشفى')).toBe('مستشفي');
  });
});
