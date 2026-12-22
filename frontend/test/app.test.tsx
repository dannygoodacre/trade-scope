import { render, screen } from '@testing-library/react';
import { SIDES } from '@trade-scope/shared';
import { expect, test } from 'vitest';
import { App } from '../src/app/App.tsx';

test('shows the app name', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Trade Scope' })).toBeTruthy();
});

test('shared resolves from source, without a build', () => {
  expect(SIDES).toContain('BUY');
});
