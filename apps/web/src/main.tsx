import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './app/router';
import { isPasswordChangeRequired, isUnauthenticated, sessionKey } from './features/session/api';
import { ApiError } from './shared/lib/api';
import { ToastProvider } from './shared/ui/Toast';
import './shared/styles/index.css';

/**
 * Qualquer 401 (sessão expirou, saiu em outra aba, o administrador encerrou) ou pedido de
 * troca de senha faz a sessão ser conferida de novo; a guarda leva a pessoa para a tela certa.
 */
const recheckSession = (error: unknown) => {
  if (isUnauthenticated(error) || isPasswordChangeRequired(error))
    void queryClient.invalidateQueries({ queryKey: sessionKey });
};

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.queryKey[0] !== sessionKey[0]) recheckSession(error);
    },
  }),
  mutationCache: new MutationCache({ onError: recheckSession }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
