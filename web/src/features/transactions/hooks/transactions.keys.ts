import { cleanTransactionFilters } from '../transactions.api';
import type { TransactionsFilters } from '../transactions.types';

/** Hierarchical TanStack Query keys for transactions list and detail caches. */
export const transactionKeys = {
  all: ['transactions'] as const,
  lists: () => [...transactionKeys.all, 'list'] as const,
  list: (filters: TransactionsFilters = {}) =>
    [...transactionKeys.lists(), cleanTransactionFilters(filters)] as const,
  details: () => [...transactionKeys.all, 'detail'] as const,
  detail: (id: number) => [...transactionKeys.details(), id] as const,
};
