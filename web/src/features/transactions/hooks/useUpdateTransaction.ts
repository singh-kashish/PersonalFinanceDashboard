import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateTransaction } from '../transactions.api';
import type {
  Transaction,
  TransactionApiError,
  TransactionsListResponse,
  UpdateTransactionPayload,
  UpdateTransactionVariables,
} from '../transactions.types';
import {
  formatOptimisticAmount,
  invalidateTransactionsAndAnalytics,
  prepareOptimisticMutation,
  rollbackTransactionsCache,
  type TransactionsMutationContext,
} from './optimisticCache';
import { transactionKeys } from './transactions.keys';

const applyOptimisticPatch = (
  existing: Transaction,
  patch: UpdateTransactionPayload,
): Transaction => ({
  ...existing,
  ...(patch.amount !== undefined && { amount: formatOptimisticAmount(patch.amount) }),
  ...(patch.type !== undefined && { type: patch.type }),
  ...(patch.category !== undefined && { category: patch.category.trim().toUpperCase() }),
  ...(patch.description !== undefined && { description: patch.description }),
  ...(patch.date !== undefined && { date: patch.date }),
  updatedAt: new Date().toISOString(),
});

/** Updates a transaction with optimistic list/detail updates, error rollback, and analytics invalidation. */
export const useUpdateTransaction = () => {
  const queryClient = useQueryClient();

  return useMutation<
    Transaction,
    TransactionApiError,
    UpdateTransactionVariables,
    TransactionsMutationContext
  >({
    mutationFn: ({ id, data }) => updateTransaction(id, data),
    onMutate: async ({ id, data }) => {
      const context = await prepareOptimisticMutation(queryClient, id);

      queryClient.setQueriesData<TransactionsListResponse>(
        { queryKey: transactionKeys.lists() },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            transactions: old.transactions.map((tx) =>
              tx.id === id ? applyOptimisticPatch(tx, data) : tx,
            ),
          };
        },
      );

      if (context.previousDetail) {
        queryClient.setQueryData<Transaction>(
          transactionKeys.detail(id),
          applyOptimisticPatch(context.previousDetail, data),
        );
      }

      return context;
    },
    onError: (_error, _variables, context) => {
      rollbackTransactionsCache(queryClient, context);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(transactionKeys.detail(updated.id), updated);
      return invalidateTransactionsAndAnalytics(queryClient);
    },
  });
};
