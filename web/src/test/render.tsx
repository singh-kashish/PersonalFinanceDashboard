import React from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterContextProvider } from '@tanstack/react-router';
import { routeTree } from '@/routeTree.gen';
import { useAuthStore } from '@/features/auth/store/useAuthStore';

interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  initialAuth?: {
    user: { id: number; email: string; name: string | null } | null;
    accessToken: string | null;
    isAuthenticated: boolean;
  };
}

const createTestRouter = () => {
  return createRouter({ routeTree });
};

export const renderWithProviders = (
  ui: React.ReactElement,
  options: CustomRenderOptions = {}
) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });

  const router = createTestRouter();

  const { initialAuth } = options;

  // Set up auth store if provided
  if (initialAuth) {
    useAuthStore.setState({
      user: initialAuth.user,
      accessToken: initialAuth.accessToken,
      isAuthenticated: initialAuth.isAuthenticated,
      isBootstrapping: false,
    });
  }

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <RouterContextProvider router={router}>{children}</RouterContextProvider>
    </QueryClientProvider>
  );

  return render(ui, {
    wrapper: Wrapper,
    ...options,
  } as RenderOptions);
};

export { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
