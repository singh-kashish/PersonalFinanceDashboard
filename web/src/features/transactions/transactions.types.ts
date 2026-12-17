/** Transaction direction; money amounts are always positive strings. */
export type TransactionType = 'INCOME' | 'EXPENSE';

export type TransactionSortField =
  | 'amount'
  | 'category'
  | 'date'
  | 'createdAt'
  | 'updatedAt';

export type SortOrder = 'asc' | 'desc';

export interface Transaction {
  id: number;
  /** Fixed-precision decimal string with 2 decimal places, e.g. "450.75". */
  amount: string;
  type: TransactionType;
  category: string;
  description: string | null;
  date: string;
  userId: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionsFilters {
  page?: number;
  limit?: number;
  sortBy?: TransactionSortField;
  order?: SortOrder;
  type?: TransactionType;
  category?: string;
  search?: string;
  minAmount?: string;
  maxAmount?: string;
  from?: string;
  to?: string;
}

export interface TransactionsPagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface TransactionsListResponse {
  transactions: Transaction[];
  pagination: TransactionsPagination;
}

export interface CreateTransactionPayload {
  /** Positive decimal string with at most 2 decimal places, e.g. "450.75". */
  amount: string;
  type: TransactionType;
  category: string;
  description?: string;
  date?: string;
}

export interface UpdateTransactionPayload {
  amount?: string;
  type?: TransactionType;
  category?: string;
  description?: string;
  date?: string;
}

export interface UpdateTransactionVariables {
  id: number;
  data: UpdateTransactionPayload;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ValidationIssue {
  path?: Array<string | number>;
  message: string;
}

export interface ApiErrorBody {
  success?: false;
  message?: string;
  errors?: Record<string, string | string[]>;
  issues?: ValidationIssue[];
}

/** Normalized API error with HTTP status and per-field validation messages. */
export class TransactionApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(
    message: string,
    status: number,
    fieldErrors: Record<string, string> = {},
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'TransactionApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}
