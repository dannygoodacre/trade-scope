import { useQueryClient } from '@tanstack/react-query';
import type { Trade, TradePage } from '@trade-scope/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { HttpError } from '../../api/errors.ts';
import { deleteTrade } from '../../api/trades.ts';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog.tsx';
import { Button } from '../../components/ui/button.tsx';
import { tradeName } from './format.ts';

interface Props {
  trade: Trade;
  open: boolean;
  onClose: (deleted: boolean) => void;
  /** The element that gets focus when the dialog closes. */
  finalFocus: () => HTMLElement | null;
}

/** Loaded on demand, with the toaster, to stay out of the first page's budget (FI7). */
export function DeleteTradeDialog({ trade, open, onClose, finalFocus }: Props) {
  const client = useQueryClient();
  // Not useMutation's isPending, which updates a moment later: a second click could get in before it.
  const [pending, setPending] = useState(false);
  const name = tradeName(trade);

  const confirm = async () => {
    setPending(true);
    const error = await deleteTrade(trade.id).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    const alreadyGone = error instanceof HttpError && error.status === 404;
    const deleted = error === undefined || alreadyGone;
    if (deleted) {
      // FI4: out of every cached page now, so it can't show while the refetch runs, or after one that fails.
      client.setQueriesData<TradePage>(
        { queryKey: ['trades'] },
        (page) =>
          page && {
            ...page,
            trades: page.trades.filter(({ id }) => id !== trade.id),
            totalItems: Math.max(0, page.totalItems - 1),
          },
      );
    }
    // After a failure too: a request that got no answer may still have deleted the trade.
    void client.invalidateQueries({ queryKey: ['trades'] });
    setPending(false);
    onClose(deleted);

    if (alreadyGone) toast.info(`${name} was already deleted.`);
    else if (deleted) toast.success(`Deleted ${name}.`);
    else if (error instanceof HttpError) toast.error(`The server couldn't delete ${name}.`);
    else toast.error(`${name} may not have been deleted: the server didn't confirm it.`);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={() => {
        // Once the request is sent, closing would look like cancelling it.
        if (!pending) onClose(false);
      }}
    >
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes the trade and its executions. It can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant='outline' disabled={pending} onClick={() => onClose(false)}>
            Cancel
          </Button>
          {/* Focusable while disabled, or the keyboard would lose its place. */}
          <Button
            variant='destructive'
            disabled={pending}
            focusableWhenDisabled
            className='aria-disabled:opacity-50'
            onClick={() => void confirm()}
          >
            {pending ? 'Deleting…' : 'Delete trade'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
