import { Navigate, type RouteObject } from 'react-router';
import { NewTradeLoadError, NewTradePage } from '../features/new-trade/NewTradePage.tsx';
import { TradesPage } from '../features/trades/TradesPage.tsx';
import { AppShell } from './AppShell.tsx';
import { NotFound } from './NotFound.tsx';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      // Replaces, so Back doesn't return to / and bounce forward again.
      { path: '/', element: <Navigate to='/trades' replace /> },
      { path: '/trades', element: <TradesPage /> },
      { path: '/trades/new', element: <NewTradePage />, errorElement: <NewTradeLoadError /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
