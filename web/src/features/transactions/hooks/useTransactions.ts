import { useQuery } from '@tanstack/react-query';
import { getTransactions } from '../transactions.api';
import type {
  TransactionApiError,
  TransactionsFilters,
  TransactionsListResponse,
} from '../transactions.types';
import { transactionKeys } from './transactions.keys';

/** Fetches paginated transactions scoped by the provided filter and sort options. */
export const useTransactions = (filters: TransactionsFilters = {}) =>
  useQuery<TransactionsListResponse, TransactionApiError>({
    queryKey: transactionKeys.list(filters),
    queryFn: ({ signal }) => getTransactions(filters, signal),
  });
