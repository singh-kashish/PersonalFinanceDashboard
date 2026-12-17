import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as AuthHelpers from '@/features/auth/AuthHelpers';
import { useAuthStore } from '@/features/auth/store/useAuthStore';
import { useErrorStore } from '@/features/error/useErrorStore';
import { refreshQueue } from '@/utils/refreshQueue';
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  getTransactions,
  updateTransaction,
} from './transactions.api';
import {
  TransactionApiError,
  type Transaction,
  type TransactionsListResponse,
} from './transactions.types';

const server = setupServer();

const makeTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 1,
  amount: '450.75',
  type: 'EXPENSE',
  category: 'FOOD',
  description: 'Groceries',
  date: '2026-12-01T10:00:00.000Z',
  userId: 7,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

describe('transactions.api (MSW)', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    AuthHelpers.setAccessToken('valid-token');
    refreshQueue.setRefreshing(false);
    refreshQueue.process(null);
    useAuthStore.setState({
      user: { id: 7, email: 'user@example.com', name: 'Test User' },
      accessToken: 'valid-token',
      isAuthenticated: true,
      isBootstrapping: false,
    });
    useErrorStore.setState({ globalErrorType: 'none', message: null });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  describe('success paths', () => {
    it('lists transactions with filters and pagination and keeps money as string', async () => {
      let capturedUrl = '';
      const payload: TransactionsListResponse = {
        transactions: [makeTransaction({ id: 10, amount: '1250.50' })],
        pagination: { total: 21, page: 2, limit: 10, pages: 3 },
      };

      server.use(
        http.get('*/transactions', ({ request }) => {
          capturedUrl = request.url;
          return HttpResponse.json({ success: true, data: payload });
        }),
      );

      const result = await getTransactions({
        page: 2,
        limit: 10,
        sortBy: 'amount',
        order: 'desc',
        type: 'EXPENSE',
        category: 'FOOD',
        search: 'groceries',
        minAmount: '10.00',
        maxAmount: '5000.00',
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-31T23:59:59.999Z',
      });

      const params = new URL(capturedUrl).searchParams;
      expect(params.get('page')).toBe('2');
      expect(params.get('limit')).toBe('10');
      expect(params.get('sortBy')).toBe('amount');
      expect(params.get('order')).toBe('desc');
      expect(params.get('type')).toBe('EXPENSE');
      expect(params.get('category')).toBe('FOOD');
      expect(params.get('search')).toBe('groceries');
      expect(params.get('minAmount')).toBe('10.00');
      expect(params.get('maxAmount')).toBe('5000.00');
      expect(params.get('from')).toBe('2026-12-01T00:00:00.000Z');
      expect(params.get('to')).toBe('2026-12-31T23:59:59.999Z');

      expect(result).toEqual(payload);
      expect(typeof result.transactions[0]?.amount).toBe('string');
    });

    it('omits empty string and undefined filter params from query string', async () => {
      let capturedUrl = '';

      server.use(
        http.get('*/transactions', ({ request }) => {
          capturedUrl = request.url;
          return HttpResponse.json({
            success: true,
            data: {
              transactions: [],
              pagination: { total: 0, page: 1, limit: 10, pages: 0 },
            },
          });
        }),
      );

      await getTransactions({
        page: 1,
        search: '',
        category: '   ',
        minAmount: undefined,
      });

      const params = new URL(capturedUrl).searchParams;
      expect(params.get('page')).toBe('1');
      expect(params.has('search')).toBe(false);
      expect(params.has('category')).toBe(false);
      expect(params.has('minAmount')).toBe(false);
    });

    it('fetches a single transaction by id', async () => {
      const tx = makeTransaction({ id: 42, amount: '99.95' });

      server.use(
        http.get('*/transactions/42', () => {
          return HttpResponse.json({ success: true, data: tx });
        }),
      );

      const result = await getTransaction(42);
      expect(result).toEqual(tx);
      expect(result.amount).toBe('99.95');
    });

    it('creates a transaction with string amount', async () => {
      let receivedBody: unknown;
      const created = makeTransaction({ id: 99, amount: '450.75', category: 'SALARY', type: 'INCOME' });

      server.use(
        http.post('*/transactions', async ({ request }) => {
          receivedBody = await request.json();
          return HttpResponse.json({ success: true, message: 'Transaction added', data: created }, { status: 201 });
        }),
      );

      const result = await createTransaction({
        amount: '450.75',
        type: 'INCOME',
        category: 'SALARY',
        description: 'Bonus',
      });

      expect(receivedBody).toEqual({
        amount: '450.75',
        type: 'INCOME',
        category: 'SALARY',
        description: 'Bonus',
      });
      expect(result).toEqual(created);
    });

    it('updates a transaction via PATCH', async () => {
      let receivedBody: unknown;
      const updated = makeTransaction({ id: 5, amount: '300.00', category: 'RENT' });

      server.use(
        http.patch('*/transactions/5', async ({ request }) => {
          receivedBody = await request.json();
          return HttpResponse.json({ success: true, data: updated });
        }),
      );

      const result = await updateTransaction(5, { amount: '300.00', category: 'RENT' });
      expect(receivedBody).toEqual({ amount: '300.00', category: 'RENT' });
      expect(result).toEqual(updated);
    });

    it('deletes a transaction via DELETE', async () => {
      let deletedId = '';

      server.use(
        http.delete('*/transactions/:id', ({ params }) => {
          deletedId = String(params.id);
          return HttpResponse.json({ success: true, message: 'Deleted', data: 'Deleted' });
        }),
      );

      await expect(deleteTransaction(15)).resolves.toBeUndefined();
      expect(deletedId).toBe('15');
    });
  });

  describe('401 -> refresh -> retry', () => {
    it('refreshes the access token on 401 and retries the transaction request', async () => {
      AuthHelpers.setAccessToken('expired-token');
      let refreshCalls = 0;
      const tx = makeTransaction({ id: 1, amount: '120.00' });

      server.use(
        http.get('*/transactions', ({ request }) => {
          if (request.headers.get('authorization') === 'Bearer refreshed-token') {
            return HttpResponse.json({
              success: true,
              data: {
                transactions: [tx],
                pagination: { total: 1, page: 1, limit: 10, pages: 1 },
              },
            });
          }
          return HttpResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
        }),
        http.post('*/auth/refresh', () => {
          refreshCalls += 1;
          return HttpResponse.json({
            success: true,
            message: 'Refreshed',
            data: { accessToken: 'refreshed-token' },
          });
        }),
      );

      const result = await getTransactions();

      expect(refreshCalls).toBe(1);
      expect(result.transactions).toEqual([tx]);
      expect(AuthHelpers.getAccessToken()).toBe('refreshed-token');
    });
  });

  describe('validation error mapping', () => {
    it('maps Express validate middleware 400 message into TransactionApiError fieldErrors', async () => {
      server.use(
        http.post('*/transactions', () => {
          return HttpResponse.json(
            {
              success: false,
              message: 'Money allows at most 2 decimal places, Category is required',
            },
            { status: 400 },
          );
        }),
      );

      let caught: unknown;
      try {
        await createTransaction({ amount: '10.123', type: 'EXPENSE', category: '' });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(TransactionApiError);
      const apiErr = caught as TransactionApiError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.message).toBe('Money allows at most 2 decimal places, Category is required');
      expect(apiErr.fieldErrors).toEqual({
        amount: 'Money allows at most 2 decimal places',
        category: 'Category is required',
      });
    });

    it('maps structured errors object from 400 response into fieldErrors', async () => {
      server.use(
        http.patch('*/transactions/3', () => {
          return HttpResponse.json(
            {
              success: false,
              message: 'Validation failed',
              errors: {
                amount: ['Money must be greater than zero'],
                description: 'Description too long',
              },
            },
            { status: 400 },
          );
        }),
      );

      let caught: unknown;
      try {
        await updateTransaction(3, { amount: '0' });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(TransactionApiError);
      const apiErr = caught as TransactionApiError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.fieldErrors).toEqual({
        amount: 'Money must be greater than zero',
        description: 'Description too long',
      });
    });

    it('maps Zod-style issues array into fieldErrors', async () => {
      server.use(
        http.post('*/transactions', () => {
          return HttpResponse.json(
            {
              success: false,
              message: 'Validation failed',
              issues: [
                { path: ['date'], message: 'Invalid ISO datetime' },
                { path: ['type'], message: 'Invalid transaction type' },
              ],
            },
            { status: 400 },
          );
        }),
      );

      let caught: unknown;
      try {
        await createTransaction({ amount: '10.00', type: 'EXPENSE', category: 'FOOD', date: 'bad' });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(TransactionApiError);
      const apiErr = caught as TransactionApiError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.fieldErrors).toEqual({
        date: 'Invalid ISO datetime',
        type: 'Invalid transaction type',
      });
    });

    it('maps 500 responses into TransactionApiError preserving status and message', async () => {
      server.use(
        http.get('*/transactions/999', () => {
          return HttpResponse.json({ success: false, message: 'Internal server error' }, { status: 500 });
        }),
      );

      await expect(getTransaction(999)).rejects.toMatchObject({
        name: 'TransactionApiError',
        status: 500,
        message: 'Internal server error',
        fieldErrors: {},
      });
    });
  });
});
