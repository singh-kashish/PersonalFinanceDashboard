import { isAxiosError } from 'axios';
import { apiClient } from '@/lib/apiClient';
import {
  TransactionApiError,
  type ApiErrorBody,
  type ApiSuccess,
  type CreateTransactionPayload,
  type Transaction,
  type TransactionsFilters,
  type TransactionsListResponse,
  type UpdateTransactionPayload,
} from './transactions.types';

const FIELD_HINT_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['amount', /\b(money|amount|decimal)\b/i],
  ['category', /\bcategory\b/i],
  ['description', /\bdescription\b/i],
  ['date', /\b(date|datetime)\b/i],
  ['type', /\b(type|income|expense)\b/i],
];

const splitValidationClauses = (message: string): string[] => {
  const rawParts = message.split(', ');
  const clauses: string[] = [];

  for (const part of rawParts) {
    if (part.startsWith('received ') && clauses.length > 0) {
      clauses[clauses.length - 1] = `${clauses[clauses.length - 1]}, ${part}`;
    } else if (part.trim().length > 0) {
      clauses.push(part.trim());
    }
  }

  return clauses;
};

const extractFieldErrors = (
  status: number,
  body: ApiErrorBody | undefined,
): Record<string, string> => {
  const fieldErrors: Record<string, string> = {};
  if (!body) return fieldErrors;

  if (body.errors && typeof body.errors === 'object') {
    for (const [field, value] of Object.entries(body.errors)) {
      const msg = Array.isArray(value) ? value[0] : value;
      if (typeof msg === 'string' && msg.length > 0) {
        fieldErrors[field] = msg;
      }
    }
    if (Object.keys(fieldErrors).length > 0) {
      return fieldErrors;
    }
  }

  if (Array.isArray(body.issues)) {
    for (const issue of body.issues) {
      const field = issue.path?.[0];
      if (field !== undefined && typeof issue.message === 'string' && !(String(field) in fieldErrors)) {
        fieldErrors[String(field)] = issue.message;
      }
    }
    if (Object.keys(fieldErrors).length > 0) {
      return fieldErrors;
    }
  }

  if ((status === 400 || status === 422) && typeof body.message === 'string') {
    for (const clause of splitValidationClauses(body.message)) {
      for (const [field, pattern] of FIELD_HINT_PATTERNS) {
        if (pattern.test(clause) && !(field in fieldErrors)) {
          fieldErrors[field] = clause;
          break;
        }
      }
    }
  }

  return fieldErrors;
};

/** Converts an Axios or unknown request failure into a TransactionApiError. */
export const mapTransactionApiError = (error: unknown): TransactionApiError => {
  if (error instanceof TransactionApiError) {
    return error;
  }

  if (isAxiosError<ApiErrorBody>(error)) {
    const status = error.response?.status ?? 0;
    const body = error.response?.data;
    const message =
      (typeof body?.message === 'string' && body.message.length > 0 ? body.message : undefined) ??
      error.message ??
      'Transaction request failed';
    const fieldErrors = extractFieldErrors(status, body);

    return new TransactionApiError(message, status, fieldErrors, { cause: error });
  }

  if (error instanceof Error) {
    return new TransactionApiError(error.message, 0, {}, { cause: error });
  }

  return new TransactionApiError('Transaction request failed', 0);
};

const STRING_FILTER_KEYS = [
  'category',
  'search',
  'minAmount',
  'maxAmount',
  'from',
  'to',
] as const;

/** Removes undefined and blank string filter values so empty UI inputs do not trigger server 400s. */
export const cleanTransactionFilters = (
  filters: TransactionsFilters = {},
): TransactionsFilters => {
  const cleaned: TransactionsFilters = {};

  if (filters.page !== undefined) cleaned.page = filters.page;
  if (filters.limit !== undefined) cleaned.limit = filters.limit;
  if (filters.sortBy !== undefined) cleaned.sortBy = filters.sortBy;
  if (filters.order !== undefined) cleaned.order = filters.order;
  if (filters.type !== undefined) cleaned.type = filters.type;

  for (const key of STRING_FILTER_KEYS) {
    const value = filters[key];
    if (value !== undefined) {
      const trimmed = value.trim();
      if (trimmed !== '') {
        cleaned[key] = trimmed;
      }
    }
  }

  return cleaned;
};

const withMappedError = async <T>(request: () => Promise<T>): Promise<T> => {
  try {
    return await request();
  } catch (error) {
    throw mapTransactionApiError(error);
  }
};

/** GET /transactions with optional filters, sorting, and pagination. */
export const getTransactions = (
  filters: TransactionsFilters = {},
  signal?: AbortSignal,
): Promise<TransactionsListResponse> =>
  withMappedError(async () => {
    const res = await apiClient.get<ApiSuccess<TransactionsListResponse>>('/transactions', {
      params: cleanTransactionFilters(filters),
      signal,
    });
    return res.data.data;
  });

/** GET /transactions/:id */
export const getTransaction = (
  id: number,
  signal?: AbortSignal,
): Promise<Transaction> =>
  withMappedError(async () => {
    const res = await apiClient.get<ApiSuccess<Transaction>>(`/transactions/${id}`, {
      signal,
    });
    return res.data.data;
  });

/** POST /transactions */
export const createTransaction = (
  payload: CreateTransactionPayload,
): Promise<Transaction> =>
  withMappedError(async () => {
    const res = await apiClient.post<ApiSuccess<Transaction>>('/transactions', payload);
    return res.data.data;
  });

/** PATCH /transactions/:id */
export const updateTransaction = (
  id: number,
  payload: UpdateTransactionPayload,
): Promise<Transaction> =>
  withMappedError(async () => {
    const res = await apiClient.patch<ApiSuccess<Transaction>>(`/transactions/${id}`, payload);
    return res.data.data;
  });

/** DELETE /transactions/:id */
export const deleteTransaction = (id: number): Promise<void> =>
  withMappedError(async () => {
    await apiClient.delete<ApiSuccess<string>>(`/transactions/${id}`);
  });
