import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { buttonVariants } from '../components/ui/button.tsx';

const navLink = 'text-muted-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground';

/** The outlet's context. A page calls it with the toaster, which it loads on demand (FI7), before its first toast. */
export type ShowToaster = (toaster: React.ReactNode) => void;

export function AppShell() {
  // Here, not in the page, so a toast outlives a change of route.
  const [toaster, setToaster] = useState<React.ReactNode>(null);
  return (
    <>
      <header className='border-b bg-card'>
        <div className='mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3'>
          <span className='font-semibold'>Trade Scope</span>
          <nav aria-label='Main' className='flex grow items-center justify-between gap-2'>
            {/* `end`: otherwise this also counts as the current page on /trades/new. */}
            <NavLink to='/trades' end className={buttonVariants({ variant: 'ghost', className: navLink })}>
              Trades
            </NavLink>
            <NavLink to='/trades/new' className={buttonVariants()}>
              New trade
            </NavLink>
          </nav>
        </div>
      </header>
      <main className='mx-auto max-w-7xl px-4 py-6'>
        <Outlet context={setToaster satisfies ShowToaster} />
      </main>
      {toaster}
    </>
  );
}
