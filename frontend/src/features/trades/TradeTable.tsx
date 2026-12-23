import type { Trade } from '@trade-scope/shared';
import { ChevronRight } from 'lucide-react';
import { cn } from 'cn';
import { Fragment, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.tsx';
import { formatCount, formatDate, formatDateTime, formatPnl, formatTime, isZero, tradeName } from './format.ts';

const NUMERIC = 'text-right tabular-nums';

// FI2: Direction, Shares and Gross P&L are the API's summary.
const columns: { header: string; className?: string; cell: (trade: Trade) => React.ReactNode }[] = [
  { header: 'Date', className: 'tabular-nums', cell: (trade) => formatDate(trade.date) },
  { header: 'Symbol', className: 'font-medium', cell: (trade) => trade.symbol },
  { header: 'Direction', cell: (trade) => (trade.summary.direction === 'LONG' ? 'Long' : 'Short') },
  { header: 'Shares', className: NUMERIC, cell: (trade) => formatCount(trade.summary.shares) },
  { header: 'Gross P&L', className: NUMERIC, cell: (trade) => <GrossPnl value={trade.summary.grossPnl} /> },
  // The extra space keeps it apart from the right-aligned number before it.
  { header: 'Sector', className: 'pl-8', cell: (trade) => trade.sector },
  { header: 'Volume', className: NUMERIC, cell: (trade) => formatCount(trade.volume) },
  { header: 'Float', className: NUMERIC, cell: (trade) => formatCount(trade.float) },
];

function GrossPnl({ value }: { value: string }) {
  const colour = isZero(value) ? undefined : value.startsWith('-') ? 'text-loss' : 'text-profit';
  return <span className={colour}>{formatPnl(value)}</span>;
}

/** Opens the confirm dialog. Rejects if its code can't be loaded. */
type OnDelete = (trade: Trade, button: HTMLElement) => Promise<void>;

export function TradeTable({ trades, onDelete }: { trades: Trade[]; onDelete: OnDelete }) {
  // By trade, not by position, so an open row stays with its trade when a refetch or another page moves the rows.
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const toggle = (id: number) => setOpen((ids) => ids.symmetricDifference(new Set([id])));

  return (
    // Focusable, so a narrow screen can scroll it by keyboard. A size container, so the details can be as wide as what's
    // visible, not as the whole table.
    <section
      aria-label='Trades table'
      tabIndex={0}
      className='@container relative overflow-x-auto rounded-lg border bg-card outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
    >
      <Table aria-label='Trades'>
        <TableHeader>
          <TableRow className='hover:bg-transparent'>
            <TableHead scope='col' className='h-9 w-9 px-1 py-0'>
              <span className='sr-only'>Details</span>
            </TableHead>
            {columns.map(({ header, className }) => (
              <TableHead key={header} scope='col' className={cn('h-9 text-muted-foreground', className)}>
                {header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {trades.map((trade) => {
            const expanded = open.has(trade.id);
            const detailsId = `trade-${trade.id}-details`;
            return (
              <Fragment key={trade.id}>
                <TableRow
                  className='cursor-pointer'
                  // A larger target for the mouse; the button is what the keyboard and screen readers use.
                  onClick={() => {
                    // Dragging over a row to copy from it ends in a click too.
                    if (getSelection()?.isCollapsed !== false) toggle(trade.id);
                  }}
                >
                  <TableCell className='w-9 px-1 py-0'>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label={`Details of ${tradeName(trade)}`}
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      onClick={(event) => {
                        // Or the row would toggle it straight back.
                        event.stopPropagation();
                        toggle(trade.id);
                      }}
                    >
                      <ChevronRight aria-hidden className='group-aria-expanded/button:rotate-90' />
                    </Button>
                  </TableCell>
                  {columns.map(({ header, className, cell }) => (
                    <TableCell key={header} className={cn('py-1.5', className)}>
                      {cell(trade)}
                    </TableCell>
                  ))}
                </TableRow>
                {expanded && (
                  <TableRow id={detailsId} className='hover:bg-transparent'>
                    <TableCell colSpan={columns.length + 1} className='p-0 whitespace-normal'>
                      <TradeDetails trade={trade} onDelete={onDelete} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}

function TradeDetails({ trade, onDelete }: { trade: Trade; onDelete: OnDelete }) {
  return (
    <div className='sticky left-0 flex w-[100cqw] flex-col gap-4 bg-background px-2 py-3 sm:pl-9'>
      <Table aria-label={`Executions of ${tradeName(trade)}`} className='max-w-lg'>
        <TableHeader>
          <TableRow className='hover:bg-transparent'>
            {['Time', 'Side', 'Price', 'Order', 'Filled'].map((name, i) => (
              <TableHead key={name} scope='col' className={cn('h-8 text-muted-foreground', i > 1 && 'text-right')}>
                {name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {trade.executions.map((execution) => (
            <TableRow key={execution.id} className='hover:bg-transparent'>
              <TableCell className='py-1 tabular-nums'>{formatTime(execution.madeAt)}</TableCell>
              <TableCell className='py-1'>{execution.side}</TableCell>
              {/* FI2: exactly as the API returned it. */}
              <TableCell className={cn('py-1', NUMERIC)}>{execution.price}</TableCell>
              <TableCell className={cn('py-1', NUMERIC)}>{formatCount(execution.order)}</TableCell>
              <TableCell className={cn('py-1', NUMERIC)}>{formatCount(execution.filled)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {trade.news !== null && (
        <div className='max-w-prose px-2'>
          <p className='text-muted-foreground'>
            News{' '}
            {trade.newsTime !== null && (
              <time dateTime={trade.newsTime} className='tabular-nums'>
                {formatDateTime(trade.newsTime)}
              </time>
            )}
          </p>
          <p className='wrap-anywhere whitespace-pre-wrap'>{trade.news}</p>
        </div>
      )}
      <DeleteButton trade={trade} onDelete={onDelete} />
    </div>
  );
}

function DeleteButton({ trade, onDelete }: { trade: Trade; onDelete: OnDelete }) {
  const [failed, setFailed] = useState(false);
  const click = async (button: HTMLElement) => {
    setFailed(false);
    try {
      await onDelete(trade, button);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className='flex flex-wrap items-center gap-3 px-2'>
      <Button
        variant='destructive'
        size='sm'
        aria-label={`Delete trade ${tradeName(trade)}`}
        onClick={(event) => void click(event.currentTarget)}
      >
        Delete trade
      </Button>
      {/* Here, not in a toast: the toaster is loaded on demand too. */}
      {failed && (
        <p role='alert'>
          Couldn&apos;t open the delete dialog. Check that the server&apos;s running, then reload the page.
        </p>
      )}
    </div>
  );
}
