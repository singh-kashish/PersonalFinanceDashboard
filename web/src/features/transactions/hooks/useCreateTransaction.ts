import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createTransaction } from '../transactions.api';
import type {
  CreateTransactionPayload,
  Transaction,
  TransactionApiError,
  TransactionsFilters,
  TransactionsListResponse,
} from '../transactions.types';
import {
  formatOptimisticAmount,
  invalidateTransactionsAndAnalytics,
  prepareOptimisticMutation,
  rollbackTransactionsCache,
  type TransactionsMutationContext,
} from './optimisticCache';
import { transactionKeys } from './transactions.keys';

const buildOptimisticTransaction = (payload: CreateTransactionPayload): Transaction => {
  const now = new Date().toISOString();
  return {
    id: -Date.now(),
    amount: formatOptimisticAmount(payload.amount),
    type: payload.type,
    category: payload.category.trim().toUpperCase(),
    description: payload.description ?? null,
    date: payload.date ?? now,
    userId: 0,
    createdAt: now,
    updatedAt: now,
  };
};

/** Creates a transaction with optimistic list updates, error rollback, and analytics invalidation. */
export const useCreateTransaction = () => {
  const queryClient = useQueryClient();

  return useMutation<
    Transaction,
    TransactionApiError,
    CreateTransactionPayload,
    TransactionsMutationContext
  >({
    mutationFn: createTransaction,
    onMutate: async (payload) => {
      const context = await prepareOptimisticMutation(queryClient);
      const optimisticTx = buildOptimisticTransaction(payload);

      for (const [queryKey] of context.previousLists) {
        const filters = queryKey[2] as TransactionsFilters | undefined;
        if (filters?.type && filters.type !== payload.type) {
          continue;
        }

        queryClient.setQueryData<TransactionsListResponse>(queryKey, (old) => {
          if (!old) return old;
          const limit = old.pagination.limit > 0 ? old.pagination.limit : 10;
          const total = old.pagination.total + 1;
          const isFirstPage = (filters?.page ?? 1) === 1;

          return {
            transactions: isFirstPage
              ? [optimisticTx, ...old.transactions].slice(0, limit)
              : old.transactions,
            pagination: {
              ...old.pagination,
              total,
              pages: Math.ceil(total / limit),
            },
          };
        });
      }

      return context;
    },
    onError: (_error, _variables, context) => {
      rollbackTransactionsCache(queryClient, context);
    },
    onSuccess: (created) => {
      queryClient.setQueryData(transactionKeys.detail(created.id), created);
      return invalidateTransactionsAndAnalytics(queryClient);
    },
  });
};
