import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteTransaction } from '../transactions.api';
import type {
  TransactionApiError,
  TransactionsListResponse,
} from '../transactions.types';
import {
  invalidateTransactionsAndAnalytics,
  prepareOptimisticMutation,
  rollbackTransactionsCache,
  type TransactionsMutationContext,
} from './optimisticCache';
import { transactionKeys } from './transactions.keys';

/** Deletes a transaction with optimistic list removal, error rollback, and analytics invalidation. */
export const useDeleteTransaction = () => {
  const queryClient = useQueryClient();

  return useMutation<
    void,
    TransactionApiError,
    number,
    TransactionsMutationContext
  >({
    mutationFn: deleteTransaction,
    onMutate: async (id) => {
      const context = await prepareOptimisticMutation(queryClient, id);

      queryClient.setQueriesData<TransactionsListResponse>(
        { queryKey: transactionKeys.lists() },
        (old) => {
          if (!old) return old;
          const hasItem = old.transactions.some((tx) => tx.id === id);
          if (!hasItem) return old;

          const limit = old.pagination.limit > 0 ? old.pagination.limit : 10;
          const total = Math.max(0, old.pagination.total - 1);

          return {
            transactions: old.transactions.filter((tx) => tx.id !== id),
            pagination: {
              ...old.pagination,
              total,
              pages: Math.ceil(total / limit),
            },
          };
        },
      );

      return context;
    },
    onError: (_error, _id, context) => {
      rollbackTransactionsCache(queryClient, context);
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: transactionKeys.detail(id) });
      return invalidateTransactionsAndAnalytics(queryClient);
    },
  });
};
