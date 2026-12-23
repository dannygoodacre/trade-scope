import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { ContractError, NetworkError } from '../../api/errors.ts';
import { listTrades } from '../../api/trades.ts';
import { Button, buttonVariants } from '../../components/ui/button.tsx';
import { formatCount } from './format.ts';
import { Pager } from './Pager.tsx';
import { type Paging, readPaging, tradesUrl } from './paging.ts';
import { TradeTable } from './TradeTable.tsx';

export function TradesPage() {
  const [params] = useSearchParams();
  const { valid, ...paging } = readPaging(params);
  // Replaces, so Back doesn't return to the invalid URL and bounce forward again.
  return valid ? <TradeList {...paging} /> : <Navigate to={tradesUrl(paging)} replace />;
}

function TradeList({ page, limit }: Paging) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { data, error, errorUpdatedAt, isFetching, isPlaceholderData, refetch } = useQuery({
    // FI4: a create or a delete invalidates everything under 'trades'.
    queryKey: ['trades', { page, limit }],
    queryFn: ({ signal }) => listTrades({ page, limit }, signal),
    // FAT3: rows stay until the next ones arrive. A page without any has nothing to keep, only a message about itself.
    placeholderData: (previous) => (previous?.trades.length ? previous : undefined),
  });
  // A refetch in the background isn't announced, unless it's the user's retry.
  const loading = isFetching && (!data || isPlaceholderData || error !== null);

  const retry = () => {
    // The button goes away when the retry works, which would drop keyboard focus.
    heading.current?.focus();
    void refetch();
  };

  return (
    <>
      <div className='mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3'>
        <div className='flex items-baseline gap-3'>
          <h1 ref={heading} tabIndex={-1} className='text-title font-medium'>
            Trades
          </h1>
          <p role='status' className='text-sm text-muted-foreground'>
            {loading ? (
              // The delay keeps a fast response from flashing it.
              <span className='animate-in delay-200 fill-mode-backwards fade-in'>Loading…</span>
            ) : (
              !error &&
              data && (
                <span className='sr-only'>
                  {data.trades.length > 0 ? `Page ${formatCount(page)} loaded` : 'No trades on this page'}
                </span>
              )
            )}
          </p>
        </div>
        {data && data.trades.length > 0 && (
          // Not data.totalPages: right after a change of size, that still counts pages of the old size.
          <Pager page={page} limit={limit} totalPages={Math.ceil(data.totalItems / limit)} />
        )}
      </div>

      {error && (
        <div className='mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm'>
          {/* The key makes a repeated failure a new alert, so it's announced again. */}
          <p key={errorUpdatedAt} role='alert'>
            {failureMessage(error)}
            {data && ' The trades shown may be out of date.'}
          </p>
          <Button variant='outline' onClick={retry}>
            Retry
          </Button>
        </div>
      )}

      <div aria-busy={loading}>
        {data &&
          (data.trades.length > 0 ? (
            <TradeTable trades={data.trades} />
          ) : data.totalItems === 0 ? (
            <Notice text='No trades yet' link='Add your first trade' to='/trades/new' />
          ) : (
            <Notice
              text={`There are no trades on page ${formatCount(page)}.`}
              link={`Go to the last page (${formatCount(data.totalPages)})`}
              to={tradesUrl({ page: data.totalPages, limit })}
            />
          ))}
      </div>
    </>
  );
}

function Notice({ text, link, to }: { text: string; link: string; to: string }) {
  return (
    <div className='flex flex-col items-start gap-3 rounded-lg border bg-card p-4 text-sm'>
      <p>{text}</p>
      <Link to={to} className={buttonVariants({ variant: 'outline' })}>
        {link}
      </Link>
    </div>
  );
}

function failureMessage(error: Error): string {
  if (error instanceof NetworkError) return "Can't reach the server. Check that it's running, then retry.";
  if (error instanceof ContractError) return "The server's response couldn't be read. Reloading the page may help.";
  return "The server couldn't load your trades.";
}
