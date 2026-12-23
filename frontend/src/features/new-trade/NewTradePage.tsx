import { lazy, Suspense } from 'react';
import { Button } from '../../components/ui/button.tsx';

// FI7: React Aria is large, and only this form needs it.
const NewTradeForm = lazy(async () => ({ default: (await import('./NewTradeForm.tsx')).NewTradeForm }));

const heading = <h1 className='mb-6 text-title font-medium'>New trade</h1>;

export function NewTradePage() {
  return (
    <>
      {heading}
      <Suspense
        fallback={
          // The delay keeps a fast load from flashing it.
          <p role='status' className='animate-in text-sm text-muted-foreground delay-200 fill-mode-backwards fade-in'>
            Loading…
          </p>
        }
      >
        <NewTradeForm />
      </Suspense>
    </>
  );
}

/** Shown inside the app shell when the form's code can't be loaded. */
export function NewTradeLoadError() {
  return (
    <>
      {heading}
      <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm'>
        <p role='alert'>Couldn&apos;t open the form. Check that the server&apos;s running, then reload the page.</p>
        {/* A reload, not another import(): the browser remembers a failed one and wouldn't ask the server again. */}
        <Button variant='outline' onClick={() => location.reload()}>
          Reload page
        </Button>
      </div>
    </>
  );
}
