import { AxiosError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

export const createAxiosError = (status: number, config: Partial<InternalAxiosRequestConfig<unknown>> = {}): AxiosError => {
  const error = new AxiosError('Request failed', String(status));
  const response: AxiosResponse<unknown> = {
    status,
    data: {},
    headers: {} as Record<string, string>,
    config: { ...config, _retry: false } as InternalAxiosRequestConfig<unknown>,
    statusText: '',
  };
  error.response = response;
  error.config = { ...config, _retry: false } as InternalAxiosRequestConfig<unknown>;
  return error;
};
