import { AxiosError } from 'axios';

export const createAxiosError = (status: number, config: any = {}): AxiosError => {
  const error = new AxiosError('Request failed', String(status));
  error.response = { status, data: {}, headers: {}, config: { ...config, _retry: false } } as any;
  error.config = { ...config, _retry: false } as any;
  return error;
};
