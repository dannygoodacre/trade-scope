import type * as React from 'react';
import { cn } from 'cn';

// Edited: only the parts FormField uses, with the generated label.tsx merged in. FieldLabel is without its styles for
// labels that wrap a whole control, Field without its horizontal layouts, and FieldError without its list of errors.
function Field({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div role='group' data-slot='field' className={cn('flex w-full flex-col gap-2 *:w-full', className)} {...props} />
  );
}

function FieldLabel({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    <label
      data-slot='field-label'
      className={cn('flex items-center gap-2 text-sm leading-snug font-medium select-none', className)}
      {...props}
    />
  );
}

function FieldError({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role='alert'
      data-slot='field-error'
      className={cn('text-sm font-normal text-destructive', className)}
      {...props}
    />
  );
}

export { Field, FieldError, FieldLabel };
