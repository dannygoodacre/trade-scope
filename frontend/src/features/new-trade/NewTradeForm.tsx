import { type CalendarDate, getLocalTimeZone, today } from '@internationalized/date';
import { SECTORS } from '@trade-scope/shared';
import { useState } from 'react';
import { DateField, DatePicker, TimeField } from '../../components/DateTimeFields.tsx';
import { FormField } from '../../components/FormField.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select.tsx';

const cleanSymbol = (text: string) => text.replace(/\s/g, '').toUpperCase();

/** FAT9. Rewrites the input itself, because the cursor goes to the end whenever its text is replaced. */
function cleanSymbolInput(input: HTMLInputElement) {
  const cleaned = cleanSymbol(input.value);
  // Setting it, even to the same text, would lose the undo history.
  if (cleaned === input.value) return;
  const cursor = cleanSymbol(input.value.slice(0, input.selectionStart ?? undefined)).length;
  input.value = cleaned;
  input.setSelectionRange(cursor, cursor);
}

export function NewTradeForm() {
  // FAT8: the local date, which near midnight isn't the UTC one.
  const [date, setDate] = useState<CalendarDate | null>(() => today(getLocalTimeZone()));
  const [newsDate, setNewsDate] = useState<CalendarDate | null>(null);

  return (
    <div className='grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-5'>
      <FormField label='Symbol'>
        {(control) => (
          <Input
            {...control}
            autoComplete='off'
            spellCheck={false}
            onChange={(event) => cleanSymbolInput(event.currentTarget)}
          />
        )}
      </FormField>
      <FormField label='Sector'>
        {(control) => (
          <Select>
            <SelectTrigger {...control}>
              <SelectValue placeholder='Choose a sector' />
            </SelectTrigger>
            <SelectContent>
              {SECTORS.map((sector) => (
                <SelectItem key={sector} value={sector}>
                  {sector}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label='Date'>
        {(control) => <DatePicker {...control} value={date} onChange={setDate} maxValue={today(getLocalTimeZone())} />}
      </FormField>
      <FormField label='Volume'>
        {(control) => <Input {...control} inputMode='numeric' autoComplete='off' className='tabular-nums' />}
      </FormField>
      <FormField label='Float'>
        {(control) => <Input {...control} inputMode='numeric' autoComplete='off' className='tabular-nums' />}
      </FormField>
      <FormField label='News' className='sm:col-span-2 lg:col-span-3'>
        {(control) => <Input {...control} autoComplete='off' />}
      </FormField>
      <FormField label='News time' className='sm:col-span-2'>
        {({ id, ...control }) => (
          <div className='flex gap-2'>
            <DateField {...control} id={id} aria-label='Date' value={newsDate} onChange={setNewsDate} />
            <TimeField
              {...control}
              aria-label='Time'
              onChange={(time) => {
                if (time && !newsDate) setNewsDate(date);
              }}
            />
          </div>
        )}
      </FormField>
    </div>
  );
}
