import type { CalendarDate } from '@internationalized/date';
import { cn } from 'cn';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarHeading,
  DateInput,
  DateSegment,
  Dialog,
  Group,
  I18nProvider,
  Popover,
  DateField as AriaDateField,
  type DateFieldProps,
  DatePicker as AriaDatePicker,
  type DatePickerProps,
  TimeField as AriaTimeField,
  type TimeFieldProps,
  type TimeValue,
} from 'react-aria-components';
import { buttonVariants } from './ui/button.tsx';

/** FormField decides whether the value is invalid, so that the field is never marked without a message saying why. */
type InField<P> = Omit<P, 'children' | 'className' | 'isInvalid' | 'validate' | 'validationBehavior'> & {
  'aria-invalid'?: boolean;
};

// FI6: not the browser's locale. en-GB types and shows dates as day, month, year, and starts the calendar's week on Monday.
const FixedLocale = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider locale='en-GB'>{children}</I18nProvider>
);

// 'aria': 'native' would let the browser block a submit with its own message, ahead of the shared schema's (FI1).
const shared = { shouldForceLeadingZeros: true, validationBehavior: 'aria' } as const;

// Looks like ui/input.tsx.
const box =
  'flex h-8 w-full items-center rounded-lg border border-input bg-input/30 pl-2 text-base transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 data-invalid:border-destructive/50 data-invalid:ring-3 data-invalid:ring-destructive/40 md:text-sm';

function Segments({ className }: { className?: string }) {
  return (
    <DateInput className={cn('flex grow cursor-text items-center whitespace-nowrap tabular-nums', className)}>
      {(segment) => (
        <DateSegment
          segment={segment}
          className='rounded-sm px-0.5 outline-none data-focused:bg-primary data-focused:text-primary-foreground data-placeholder:not-data-focused:text-muted-foreground data-[type=literal]:px-0 data-[type=literal]:text-muted-foreground'
        />
      )}
    </DateInput>
  );
}

/** A date typed as day, month, year. */
export function DateField({ 'aria-invalid': isInvalid = false, ...props }: InField<DateFieldProps<CalendarDate>>) {
  return (
    <FixedLocale>
      <AriaDateField {...props} {...shared} isInvalid={isInvalid} className='min-w-0 grow'>
        <Segments className={box} />
      </AriaDateField>
    </FixedLocale>
  );
}

/** A 24-hour time. `granularity='second'` adds the seconds. */
export function TimeField({ 'aria-invalid': isInvalid = false, ...props }: InField<TimeFieldProps<TimeValue>>) {
  return (
    <FixedLocale>
      <AriaTimeField {...props} {...shared} hourCycle={24} isInvalid={isInvalid} className='min-w-0 grow'>
        <Segments className={box} />
      </AriaTimeField>
    </FixedLocale>
  );
}

/** A `DateField` with a calendar. */
export function DatePicker({ 'aria-invalid': isInvalid = false, ...props }: InField<DatePickerProps<CalendarDate>>) {
  const iconButton = buttonVariants({ variant: 'ghost', size: 'icon-sm' });
  return (
    <FixedLocale>
      <AriaDatePicker {...props} {...shared} isInvalid={isInvalid}>
        <Group className={box}>
          <Segments />
          <Button className={iconButton}>
            <CalendarIcon aria-hidden />
          </Button>
        </Group>
        <Popover className='rounded-lg bg-popover p-3 text-popover-foreground shadow-md ring-1 ring-foreground/10'>
          <Dialog className='outline-none'>
            <Calendar>
              <header className='mb-2 flex items-center justify-between'>
                <Button slot='previous' className={iconButton}>
                  <ChevronLeftIcon aria-hidden />
                </Button>
                <CalendarHeading className='text-sm font-medium' />
                <Button slot='next' className={iconButton}>
                  <ChevronRightIcon aria-hidden />
                </Button>
              </header>
              <CalendarGrid className='text-sm tabular-nums [&_th]:pb-1 [&_th]:font-normal [&_th]:text-muted-foreground'>
                {(date) => (
                  <CalendarCell
                    date={date}
                    className='flex size-8 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-accent data-disabled:cursor-default data-disabled:text-muted-foreground data-disabled:opacity-50 data-disabled:hover:bg-transparent data-focus-visible:ring-3 data-focus-visible:ring-ring/50 data-outside-month:hidden data-selected:bg-primary data-selected:text-primary-foreground data-today:font-semibold data-today:not-data-selected:underline data-today:underline-offset-4'
                  />
                )}
              </CalendarGrid>
            </Calendar>
          </Dialog>
        </Popover>
      </AriaDatePicker>
    </FixedLocale>
  );
}
