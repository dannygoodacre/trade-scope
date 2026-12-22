import { ActionIcon, Box, VisuallyHidden, Button, Card, Group, List, SegmentedControl, Table, Text, TextInput, Title } from '@mantine/core';
import { TimePicker } from '@mantine/dates';

import { inputId, useGrid } from '@/core/useGrid';

import type { RowField } from '@/core/model';
import type { ReactNode } from 'react';

const num = { input: { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' } };

export default function App() {
  const g = useGrid();
  const s = g.summary;

  const field = (index: number, key: number, name: Exclude<RowField, 'side' | 'time'>, label: string, mode: 'decimal' | 'numeric') => (
    <Table.Td valign='top'>
      <TextInput
        id={inputId(key, name)}
        aria-label={`Execution ${index + 1} ${label}`}
        value={g.rows[index][name]}
        onChange={(e) => g.update(key, name, e.currentTarget.value)}
        onKeyDown={(e) => g.onCellKeyDown(e, index)}
        error={g.errorFor(index, name)}
        inputMode={mode}
        placeholder={name === 'price' ? '0.00' : undefined}
        styles={num}
        size='xs'
      />
    </Table.Td>
  );

  const stat = (label: string, value: ReactNode, color?: string) => (
    <Group justify='space-between'>
      <Text size='sm' c='dimmed'>
        {label}
      </Text>
      <Text size='sm' c={color} fw={color ? 600 : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Text>
    </Group>
  );

  return (
    <Box component='main' p='xl' maw={1150} mx='auto' style={{ display: 'grid', gridTemplateColumns: '1fr 18rem', gap: 'var(--mantine-spacing-lg)' }}>
      <VisuallyHidden>
        <h1>New trade</h1>
      </VisuallyHidden>
      <Card withBorder>
        <Group justify='space-between' mb='md'>
          <Title order={4}>Executions · {g.date}</Title>
          <Button variant='default' size='xs' onClick={g.addRow}>
            Add execution
          </Button>
        </Group>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            g.submit();
          }}
        >
          <Table verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={24}>#</Table.Th>
                <Table.Th>Side</Table.Th>
                <Table.Th ta='right'>Price</Table.Th>
                <Table.Th ta='right'>Order</Table.Th>
                <Table.Th ta='right'>Filled</Table.Th>
                <Table.Th>Time</Table.Th>
                <Table.Th w={36}>
                  <VisuallyHidden>Actions</VisuallyHidden>
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {g.rows.map((r, i) => (
                <Table.Tr key={r.key}>
                  <Table.Td valign='top' c='dimmed' pt={8}>
                    {i + 1}
                  </Table.Td>
                  <Table.Td valign='top'>
                    <SegmentedControl
                      id={inputId(r.key, 'side')}
                      aria-label={`Execution ${i + 1} side`}
                      size='xs'
                      data={['BUY', 'SELL']}
                      value={r.side}
                      color={r.side === 'BUY' ? 'teal' : 'red'}
                      onChange={(v) => g.update(r.key, 'side', v)}
                      onKeyDown={(e) => g.onSideKeyDown(e, r.key)}
                    />
                  </Table.Td>
                  {field(i, r.key, 'price', 'price', 'decimal')}
                  {field(i, r.key, 'order', 'order quantity', 'numeric')}
                  {field(i, r.key, 'filled', 'filled quantity', 'numeric')}
                  <Table.Td valign='top'>
                    <TimePicker
                      id={inputId(r.key, 'time')}
                      withSeconds
                      value={r.time}
                      onChange={(v) => g.update(r.key, 'time', v)}
                      error={g.errorFor(i, 'time')}
                      hoursInputProps={{ 'aria-label': `Execution ${i + 1} time, hours` }}
                      minutesInputProps={{ 'aria-label': `Execution ${i + 1} time, minutes` }}
                      secondsInputProps={{
                        'aria-label': `Execution ${i + 1} time, seconds`,
                        onKeyDown: (e) => g.onCellKeyDown(e, i),
                      }}
                      size='xs'
                    />
                  </Table.Td>
                  <Table.Td valign='top'>
                    <ActionIcon
                      variant='subtle'
                      color='gray'
                      aria-label={`Remove execution ${i + 1}`}
                      onClick={() => g.removeRow(r.key)}
                    >
                      ✕
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>

          {g.tradeErrors.length > 0 && (
            <List role='alert' size='sm' c='red' mt='md'>
              {g.tradeErrors.map((m) => (
                <List.Item key={m}>{m}</List.Item>
              ))}
            </List>
          )}

          <Group justify='flex-end' mt='lg'>
            <Button type='submit'>Build payload</Button>
          </Group>
        </form>
      </Card>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--mantine-spacing-lg)' }}>
        <Card withBorder>
          <Title order={4} mb='sm'>
            Summary
          </Title>
          {stat('Bought', s.bought)}
          {stat('Sold', s.sold)}
          {stat('Position', s.net === 0 ? 'Closed ✓' : `Open: ${s.net > 0 ? '+' : ''}${s.net}`)}
          {s.grossPnl && (
            <>
              {stat('Direction', s.direction === 'LONG' ? 'Long' : 'Short')}
              {stat('Avg entry', s.avgEntry)}
              {stat('Avg exit', s.avgExit)}
              {stat(
                'Gross P&L',
                s.grossPnl.startsWith('-') ? `−${s.grossPnl.slice(1)}` : `+${s.grossPnl}`,
                s.grossPnl.startsWith('-') ? 'red.4' : 'teal.4',
              )}
            </>
          )}
        </Card>
        {g.payload !== null && (
          <Card withBorder>
            <Title order={4} mb='sm'>
              Payload
            </Title>
            <Text component='pre' data-testid='payload' size='xs' style={{ overflow: 'auto' }}>
              {JSON.stringify(g.payload, null, 2)}
            </Text>
          </Card>
        )}
      </div>
    </Box>
  );
}
