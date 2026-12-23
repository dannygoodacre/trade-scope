import { useId } from 'react';
import { Field, FieldError, FieldLabel } from './ui/field.tsx';

/** What links a control to its label and its error. Every control in the field gets all of it, but `id` only the first. */
export interface FieldControl {
  id: string;
  'aria-labelledby': string;
  'aria-describedby': string | undefined;
  'aria-invalid': boolean;
}

interface Props {
  label: string;
  error?: string | undefined;
  className?: string;
  children: (control: FieldControl) => React.ReactNode;
}

/** A labelled control with its error message. Every input in a form is in one, because shadcn's don't link errors. */
export function FormField({ label, error, className, children }: Props) {
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  return (
    <Field className={className}>
      <FieldLabel
        id={labelId}
        htmlFor={id}
        // A date or time field is a group, which a label's click doesn't focus by itself.
        onClick={(event) =>
          event.currentTarget.parentElement?.querySelector<HTMLElement>('[contenteditable=true]')?.focus()
        }
      >
        {label}
      </FieldLabel>
      {children({
        id,
        'aria-labelledby': labelId,
        'aria-describedby': error ? errorId : undefined,
        'aria-invalid': !!error,
      })}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
