// 24h segmented time field (React Aria), styled to match shadcn inputs. Value is "HH:mm:ss" or "".
import { parseTime } from '@internationalized/date';
import { DateInput, DateSegment, TimeField as AriaTimeField } from 'react-aria-components';

import type { KeyboardEvent } from 'react';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  invalid?: boolean;
  describedBy?: string;
}

export function TimeField({ id, label, value, onChange, onKeyDown, invalid, describedBy }: Props) {
  return (
    <div id={id}>
      <AriaTimeField
        aria-label={label}
        aria-describedby={describedBy}
        hourCycle={24}
        granularity='second'
        shouldForceLeadingZeros
        isInvalid={invalid}
        onKeyDown={(e) => {
          onKeyDown?.(e as unknown as KeyboardEvent);
          e.continuePropagation();
        }}
        value={value ? parseTime(value) : null}
        onChange={(t) => onChange(t ? t.toString().slice(0, 8) : '')}
      >
        <DateInput className='flex h-8 w-full items-center rounded-lg border border-input px-2.5 text-sm tabular-nums dark:bg-input/30 data-[focus-within]:border-ring data-[focus-within]:ring-3 data-[focus-within]:ring-ring/50 data-[invalid]:border-destructive'>
          {(segment) => (
            <DateSegment
              segment={segment}
              className='rounded px-0.5 outline-none data-[focused]:bg-primary data-[focused]:text-primary-foreground data-[placeholder]:text-muted-foreground'
            />
          )}
        </DateInput>
      </AriaTimeField>
    </div>
  );
}
