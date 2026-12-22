import { Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { inputId, useGrid } from '@/core/useGrid';

import { TimeField } from './TimeField';

import type { RowField } from '@/core/model';

const num = 'text-right tabular-nums';

export default function App() {
  const g = useGrid();
  const s = g.summary;

  const cell = (index: number, key: number, field: Exclude<RowField, 'side' | 'time'>, label: string, extra = {}) => {
    const error = g.errorFor(index, field);
    const row = g.rows[index];
    return (
      <TableCell className='align-top'>
        <Input
          id={inputId(key, field)}
          aria-label={`Execution ${index + 1} ${label}`}
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId(key, field)}-err` : undefined}
          value={row[field]}
          onChange={(e) => g.update(key, field, e.target.value)}
          onKeyDown={(e) => g.onCellKeyDown(e, index)}
          className={num}
          {...extra}
        />
        {error && (
          <p id={`${inputId(key, field)}-err`} className='mt-1 text-xs text-destructive'>
            {error}
          </p>
        )}
      </TableCell>
    );
  };

  return (
    <main className='mx-auto grid max-w-6xl gap-6 p-8 lg:grid-cols-[1fr_18rem]'>
      <h1 className='sr-only'>New trade</h1>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle>Executions · {g.date}</CardTitle>
          <Button variant='outline' size='sm' onClick={g.addRow}>
            Add execution
          </Button>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              g.submit();
            }}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className='w-8'>#</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead className='text-right'>Price</TableHead>
                  <TableHead className='text-right'>Order</TableHead>
                  <TableHead className='text-right'>Filled</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className='w-10'>
                    <span className='sr-only'>Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {g.rows.map((r, i) => (
                  <TableRow key={r.key}>
                    <TableCell className='pt-3 align-top text-muted-foreground tabular-nums'>{i + 1}</TableCell>
                    <TableCell className='align-top'>
                      <ToggleGroup
                        aria-label={`Execution ${i + 1} side`}
                        variant='outline'
                        size='sm'
                        spacing={0}
                        value={[r.side]}
                        onValueChange={(v) => v[0] && g.update(r.key, 'side', v[0])}
                        onKeyDown={(e) => g.onSideKeyDown(e, r.key)}
                      >
                        <ToggleGroupItem
                          id={inputId(r.key, 'side')}
                          value='BUY'
                          className='data-[pressed]:bg-emerald-600/25 data-[pressed]:text-emerald-300'
                        >
                          BUY
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value='SELL'
                          className='data-[pressed]:bg-rose-600/25 data-[pressed]:text-rose-300'
                        >
                          SELL
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </TableCell>
                    {cell(i, r.key, 'price', 'price', { inputMode: 'decimal', placeholder: '0.00' })}
                    {cell(i, r.key, 'order', 'order quantity', { inputMode: 'numeric' })}
                    {cell(i, r.key, 'filled', 'filled quantity', { inputMode: 'numeric' })}
                    <TableCell className='align-top'>
                      <TimeField
                        id={inputId(r.key, 'time')}
                        label={`Execution ${i + 1} time`}
                        value={r.time}
                        onChange={(v) => g.update(r.key, 'time', v)}
                        onKeyDown={(e) => g.onCellKeyDown(e, i)}
                        invalid={!!g.errorFor(i, 'time')}
                        describedBy={g.errorFor(i, 'time') ? `${inputId(r.key, 'time')}-err` : undefined}
                      />
                      {g.errorFor(i, 'time') && (
                        <p id={`${inputId(r.key, 'time')}-err`} className='mt-1 text-xs text-destructive'>
                          {g.errorFor(i, 'time')}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className='align-top'>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        aria-label={`Remove execution ${i + 1}`}
                        onClick={() => g.removeRow(r.key)}
                      >
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {g.tradeErrors.length > 0 && (
              <ul role='alert' className='mt-4 list-disc pl-5 text-sm text-destructive'>
                {g.tradeErrors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}

            <div className='mt-6 flex justify-end'>
              <Button type='submit'>Build payload</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <aside className='flex flex-col gap-6'>
        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className='grid grid-cols-2 gap-y-2 text-sm'>
              <dt className='text-muted-foreground'>Bought</dt>
              <dd className={num}>{s.bought}</dd>
              <dt className='text-muted-foreground'>Sold</dt>
              <dd className={num}>{s.sold}</dd>
              <dt className='text-muted-foreground'>Position</dt>
              <dd className={num}>{s.net === 0 ? 'Closed ✓' : `Open: ${s.net > 0 ? '+' : ''}${s.net}`}</dd>
              {s.grossPnl && (
                <>
                  <dt className='text-muted-foreground'>Direction</dt>
                  <dd className='text-right'>{s.direction === 'LONG' ? 'Long' : 'Short'}</dd>
                  <dt className='text-muted-foreground'>Avg entry</dt>
                  <dd className={num}>{s.avgEntry}</dd>
                  <dt className='text-muted-foreground'>Avg exit</dt>
                  <dd className={num}>{s.avgExit}</dd>
                  <dt className='text-muted-foreground'>Gross P&L</dt>
                  <dd className={`${num} font-semibold ${s.grossPnl.startsWith('-') ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {s.grossPnl.startsWith('-') ? `−${s.grossPnl.slice(1)}` : `+${s.grossPnl}`}
                  </dd>
                </>
              )}
            </dl>
          </CardContent>
        </Card>
        {g.payload !== null && (
          <Card>
            <CardHeader>
              <CardTitle>Payload</CardTitle>
            </CardHeader>
            <CardContent>
              <pre data-testid='payload' className='overflow-auto text-xs'>
                {JSON.stringify(g.payload, null, 2)}
              </pre>
            </CardContent>
          </Card>
        )}
      </aside>
    </main>
  );
}
