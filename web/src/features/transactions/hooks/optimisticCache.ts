import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type {
  Transaction,
  TransactionsListResponse,
} from '../transactions.types';
import { transactionKeys } from './transactions.keys';

export interface TransactionsMutationContext {
  previousLists: Array<[QueryKey, TransactionsListResponse | undefined]>;
  previousDetail?: Transaction;
  detailId?: number;
}

/** Normalizes a positive decimal string to 2 decimal places without float conversion. */
export const formatOptimisticAmount = (amount: string): string => {
  if (/^\d+$/.test(amount)) {
    return `${amount}.00`;
  }
  if (/^\d+\.\d$/.test(amount)) {
    return `${amount}0`;
  }
  return amount;
};

/** Cancels in-flight transaction queries and snapshots list (and optional detail) caches. */
export const prepareOptimisticMutation = async (
  queryClient: QueryClient,
  detailId?: number,
): Promise<TransactionsMutationContext> => {
  await queryClient.cancelQueries({ queryKey: transactionKeys.lists() });
  if (detailId !== undefined) {
    await queryClient.cancelQueries({ queryKey: transactionKeys.detail(detailId) });
  }

  const previousLists = queryClient.getQueriesData<TransactionsListResponse>({
    queryKey: transactionKeys.lists(),
  });
  const previousDetail =
    detailId !== undefined
      ? queryClient.getQueryData<Transaction>(transactionKeys.detail(detailId))
      : undefined;

  return { previousLists, previousDetail, detailId };
};

/** Restores snapshotted list and detail caches after a failed mutation. */
export const rollbackTransactionsCache = (
  queryClient: QueryClient,
  context: TransactionsMutationContext | undefined,
): void => {
  if (!context) return;

  for (const [queryKey, data] of context.previousLists) {
    queryClient.setQueryData(queryKey, data);
  }

  if (context.detailId !== undefined && context.previousDetail !== undefined) {
    queryClient.setQueryData(transactionKeys.detail(context.detailId), context.previousDetail);
  }
};

/** Invalidates all transaction and analytics queries after a successful mutation. */
export const invalidateTransactionsAndAnalytics = async (
  queryClient: QueryClient,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: transactionKeys.all }),
    queryClient.invalidateQueries({ queryKey: ['analytics'] }),
  ]);
};
