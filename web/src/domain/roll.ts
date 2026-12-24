/**
 * The digits a counter wheel shows on its way from one digit to the next, starting with the old one and without the new
 * one: 7 down to 2 passes 7 6 5 4 3; 9 up to 1 passes 9 0. Empty when the digit stays.
 */
export function rollRun(from: number, to: number, down: boolean): number[] {
  const run: number[] = [];
  for (let d = from; d !== to; d = (d + (down ? 9 : 1)) % 10) run.push(d);
  return run;
}

/** Without the invisible direction marks an Arabic amount carries: inside a digit-by-digit number they would mirror it. */
export const bareNumber = (text: string) => text.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');

/** The digits in a formatted amount, ones first, so 9,950 and 10,050 line up by place. */
export const digitsOf = (text: string) => (text.match(/\d/g) ?? []).map(Number).reverse();

/** The amount's size, for telling whether it went up or down. */
export const sizeOf = (text: string) => Number(text.replace(/[^\d.]/g, '')) || 0;
