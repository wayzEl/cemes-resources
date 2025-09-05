
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import CashFlow from './cash-flow';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock the branch context
jest.mock('../../lib/branch-context', () => ({
  useBranch: () => ({
    selectedBranch: 'all',
  }),
}));

// Mock server setup
const server = setupServer(
  http.get('/api/cashflow/live-kpis', () => {
    return HttpResponse.json({
      collectionsToday: 50000,
      disbursementsToday: 20000,
      transactionCharges: 5000,
      openingBalance: 1000000,
      closingBalance: 1025000,
    });
  }),
  http.get('/api/cashflow/historical', () => {
    return HttpResponse.json([
      { date: '2023-01-01', collections: 10000, disbursements: 5000, netCashFlow: 5000 },
      { date: '2023-01-02', collections: 12000, disbursements: 6000, netCashFlow: 6000 },
    ]);
  })
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('CashFlow Component', () => {
  test('renders all widgets with correct data', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CashFlow />
      </QueryClientProvider>
    );

    // Wait for the data to be loaded and displayed
    await waitFor(() => {
      // Check Opening Balance
      expect(screen.getByText('Opening Balance')).toBeInTheDocument();
      expect(screen.getByText('1,000,000')).toBeInTheDocument();

      // Check Disbursements Today
      expect(screen.getByText('Disbursements Today')).toBeInTheDocument();
      expect(screen.getByText('20,000')).toBeInTheDocument();

      // Check Transactional Expenses
      expect(screen.getByText('Transactional Expenses')).toBeInTheDocument();
      expect(screen.getByText('5,000')).toBeInTheDocument();

      // Check Collections Today
      expect(screen.getByText('Collections Today')).toBeInTheDocument();
      expect(screen.getByText('50,000')).toBeInTheDocument();

      // Check Closing Balance
      expect(screen.getByText('Closing Balance')).toBeInTheDocument();
      expect(screen.getByText('+1,025,000')).toBeInTheDocument();
    });
  });
});
