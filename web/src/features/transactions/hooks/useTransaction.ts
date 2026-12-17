import { useQuery } from '@tanstack/react-query';
import { getTransaction } from '../transactions.api';
import type { Transaction, TransactionApiError } from '../transactions.types';
import { transactionKeys } from './transactions.keys';

/** Fetches a single transaction by id. */
export const useTransaction = (id: number, enabled = true) =>
  useQuery<Transaction, TransactionApiError>({
    queryKey: transactionKeys.detail(id),
    queryFn: ({ signal }) => getTransaction(id, signal),
    enabled: enabled && id > 0,
  });
