// State and keyboard behaviour shared by both spike UIs (client spec §3, UX plan §5.1).
import { useMemo, useState } from 'react';

import { summarise, toLocalIso, validate } from './model';

import type { Row, RowField, Side } from './model';
import type { KeyboardEvent } from 'react';

let nextKey = 1;
const newRow = (side: Side): Row => ({ key: nextKey++, side, price: '', order: '', filled: '', time: '' });

export const inputId = (key: number, field: RowField) => `row-${key}-${field}`;

// The id may sit on a wrapper (Mantine SegmentedControl), so fall back to the checked/first control inside it.
const focus = (id: string) =>
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    const target = el?.matches('input, button') ? el : el?.querySelector<HTMLElement>('input:checked, input, button');
    target?.focus();
  });

export function useGrid() {
  const [rows, setRows] = useState<Row[]>(() => [newRow('BUY'), newRow('SELL')]);
  const [submitted, setSubmitted] = useState(false);
  const [payload, setPayload] = useState<unknown>(null);
  const date = useMemo(() => new Date().toLocaleDateString('en-CA'), []); // YYYY-MM-DD, local

  const validation = useMemo(() => validate(rows), [rows]);
  const summary = useMemo(() => summarise(rows), [rows]);

  const update = (key: number, field: RowField, value: string) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  const addRow = () => {
    const row = newRow('BUY');
    setRows((rs) => [...rs, row]);
    focus(inputId(row.key, 'side'));
  };

  const removeRow = (key: number) => setRows((rs) => rs.filter((r) => r.key !== key));

  /** Error for a cell, shown only after the first submit attempt. */
  const errorFor = (index: number, field: RowField) => (submitted ? validation.field[`${index}.${field}`] : undefined);

  const tradeErrors = submitted ? validation.trade : [];

  /** Enter on the last row adds a row instead of submitting. */
  const onCellKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key === 'Enter' && index === rows.length - 1) {
      e.preventDefault();
      addRow();
    }
  };

  /** B / S set the side when the side control has focus. */
  const onSideKeyDown = (e: KeyboardEvent, key: number) => {
    const k = e.key.toLowerCase();
    if (k === 'b' || k === 's') {
      e.preventDefault();
      update(key, 'side', k === 'b' ? 'BUY' : 'SELL');
    }
  };

  const submit = () => {
    setSubmitted(true);
    const firstBad = rows.findIndex((_, i) =>
      (['price', 'order', 'filled', 'time'] as const).some((f) => validation.field[`${i}.${f}`]),
    );
    if (firstBad >= 0) {
      const f = (['price', 'order', 'filled', 'time'] as const).find((x) => validation.field[`${firstBad}.${x}`])!;
      focus(inputId(rows[firstBad].key, f));
      setPayload(null);
      return;
    }
    if (validation.trade.length) {
      setPayload(null);
      return;
    }
    setPayload(
      rows.map((r) => ({
        side: r.side,
        price: r.price.trim(),
        order: Number(r.order),
        filled: Number(r.filled),
        madeAt: toLocalIso(date, r.time),
      })),
    );
  };

  return { rows, date, summary, tradeErrors, payload, update, addRow, removeRow, errorFor, onCellKeyDown, onSideKeyDown, submit };
}

export type Grid = ReturnType<typeof useGrid>;
