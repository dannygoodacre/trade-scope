import { resetLocalTimeZone } from '@internationalized/date';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SECTORS } from '@trade-scope/shared';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DateField } from '../src/components/DateTimeFields.tsx';
import { FormField } from '../src/components/FormField.tsx';
import { Input } from '../src/components/ui/input.tsx';
import { open } from './open.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetLocalTimeZone();
});

const dateShown = async () => (await screen.findByRole('group', { name: 'Date' })).textContent;

test.each([
  ['America/New_York', '02/07/2025'],
  ['UTC', '03/07/2025'],
  ['Pacific/Kiritimati', '03/07/2025'],
])('FAT8: under %s, the date defaults to the local date, %s', async (zone, shown) => {
  vi.stubEnv('TZ', zone);
  resetLocalTimeZone();
  // Only the clock, so that loading the form and findBy still run in real time.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2025-07-03T02:00:00Z') });
  open('/trades/new');
  expect(await dateShown()).toContain(shown);
});

describe('FAT9: symbol', () => {
  const type = async (value: string, cursor: number) => {
    open('/trades/new');
    const input = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Symbol' });
    // As the browser does it: the text and the cursor change, then the event fires.
    fireEvent.input(input, { target: { value, selectionStart: cursor, selectionEnd: cursor } });
    return [input.value, input.selectionStart, input.selectionEnd];
  };

  test('upper-cases and strips spaces', async () => {
    expect(await type(' a apl', 6)).toEqual(['AAPL', 4, 4]);
  });

  test('keeps the cursor in place when editing in the middle', async () => {
    expect(await type('AapPL', 2)).toEqual(['AAPPL', 2, 2]);
    cleanup();
    expect(await type('A APL', 2)).toEqual(['AAPL', 1, 1]);
  });
});

test('FAT9: the sector select has none chosen, and lists the 12 sectors in order', async () => {
  open('/trades/new');
  const sector = await screen.findByRole('combobox', { name: 'Sector' });
  expect(sector.textContent).toBe('Choose a sector');
  fireEvent.click(sector);
  const options = within(await screen.findByRole('listbox')).getAllByRole('option');
  expect(options.map((option) => option.textContent)).toEqual([...SECTORS]);
});

test('FormField links its message to the control, and leaves a valid one unmarked', () => {
  const fields = (error?: string) => (
    <>
      <FormField label='Symbol' error={error}>
        {(control) => <Input {...control} />}
      </FormField>
      <FormField label='Date' error={error}>
        {(control) => <DateField {...control} />}
      </FormField>
    </>
  );
  const { rerender } = render(fields('Not valid'));
  const controls = () => [screen.getByRole('textbox', { name: 'Symbol' }), ...screen.getAllByRole('spinbutton')];
  expect(controls()).toHaveLength(4);
  const messages = screen.getAllByRole('alert').map(({ id }) => id);
  for (const [i, control] of controls().entries()) {
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')?.split(' ')).toContain(messages[Math.min(i, 1)]);
  }

  rerender(fields());
  expect(screen.queryByRole('alert')).toBeNull();
  for (const control of controls()) {
    expect(control.getAttribute('aria-invalid')).not.toBe('true');
    expect(control.getAttribute('aria-describedby')).toBeNull();
  }
});
