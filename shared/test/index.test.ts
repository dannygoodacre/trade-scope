import { expect, test } from 'vitest';
import { SIDES } from '../src/index.ts';

test('sides are the wire values', () => {
  expect(SIDES).toEqual(['BUY', 'SELL']);
});
