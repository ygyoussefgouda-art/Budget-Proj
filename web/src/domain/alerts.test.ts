import { describe, expect, it } from 'vitest';
import { parseAlert } from './alerts';

// Made-up texts in the usual shapes (names, numbers and balances are invented). Real samples from the owner's
// banks and wallets get added here as they come in.
describe('parseAlert: payments', () => {
  it('reads InstaPay sent and received', () => {
    expect(parseAlert('You have successfully sent EGP 250.00 to Ahmed Mohamed via InstaPay. Ref: 123456')).toEqual({
      amount: 25000, currency: 'EGP', direction: 'out', merchant: 'Ahmed Mohamed',
    });
    expect(parseAlert('You have received EGP 1,500.00 from Sara Ali on 05/12/2026')).toEqual({
      amount: 150000, currency: 'EGP', direction: 'in', merchant: 'Sara Ali',
    });
  });

  it('reads a card purchase and ignores the balance', () => {
    expect(
      parseAlert('Your card ending 1234 was used for a purchase of EGP 320.50 at CARREFOUR MAADI on 05/12/2026 14:20. Available balance EGP 10,250.00'),
    ).toEqual({ amount: 32050, currency: 'EGP', direction: 'out', merchant: 'CARREFOUR MAADI' });
    expect(parseAlert('Your credit card ending 9876 was charged EGP 99.00 at NETFLIX.COM')).toMatchObject({ amount: 9900, direction: 'out' });
    expect(parseAlert('Purchase of USD 12.99 at SPOTIFY with card ending 1234')).toEqual({ amount: 1299, currency: 'USD', direction: 'out', merchant: 'SPOTIFY' });
  });

  it('reads Arabic wallet and bank messages, with Arabic digits', () => {
    expect(parseAlert('تم تحويل 100 جنيه لرقم 01012345678 بنجاح. رصيدك الحالي 450.50 جنيه')).toMatchObject({ amount: 10000, direction: 'out' });
    expect(parseAlert('تم استلام مبلغ 200 جنيه من رقم 01098765432. رصيدك الحالي 650.50 جنيه')).toMatchObject({ amount: 20000, direction: 'in' });
    expect(parseAlert('تم خصم مبلغ ٣٢٠٫٥٠ ج.م من بطاقتك المنتهية بـ 1234 لدى كارفور المعادي في 05/12')).toEqual({
      amount: 32050, currency: 'EGP', direction: 'out', merchant: 'كارفور المعادي',
    });
    expect(parseAlert('تم إيداع 5,000.00 جنيه في حسابك')).toMatchObject({ amount: 500000, direction: 'in' });
  });
});

describe('parseAlert: not payments', () => {
  it('skips codes, declined payments, balances and offers', () => {
    expect(parseAlert('Your OTP for the purchase of EGP 250 at Amazon is 123456')).toBeNull();
    expect(parseAlert('كود التحقق الخاص بك هو 4455 لعملية شراء بمبلغ 300 جنيه')).toBeNull();
    expect(parseAlert('Your transaction of EGP 500 at NOON was declined')).toBeNull();
    expect(parseAlert('Your available balance is EGP 5,000.00')).toBeNull();
    expect(parseAlert('Get 20% cashback when you pay with InstaPay! Offer ends soon')).toBeNull();
    expect(parseAlert('')).toBeNull();
    expect(parseAlert('Paid at the shop')).toBeNull(); // no amount
  });
});
