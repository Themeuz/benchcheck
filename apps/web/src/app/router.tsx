import { createBrowserRouter } from 'react-router';
import { EmptyState, PageLoader } from '../shared/ui/Feedback';
import { Layout } from './Layout';

// Cada tela é baixada só quando aberta, para o app iniciar mais rápido.
const commands = async () => ({
  Component: (await import('../features/commands/CommandsPage')).CommandsPage,
});
const profileEditor = async () => ({
  Component: (await import('../features/profiles/ProfileEditorPage')).ProfileEditorPage,
});

export const router = createBrowserRouter([
  {
    element: <Layout />,
    HydrateFallback: PageLoader,
    children: [
      {
        path: '/',
        lazy: async () => ({
          Component: (await import('../features/dashboard/DashboardPage')).DashboardPage,
        }),
      },
      {
        path: '/executions',
        lazy: async () => ({
          Component: (await import('../features/executions/ExecutionsPage')).ExecutionsPage,
        }),
      },
      {
        path: '/executions/new',
        lazy: async () => ({
          Component: (await import('../features/executions/NewExecutionPage')).NewExecutionPage,
        }),
      },
      {
        path: '/executions/:id',
        lazy: async () => ({
          Component: (await import('../features/executions/ExecutionRunPage')).ExecutionRunPage,
        }),
      },
      {
        path: '/profiles',
        lazy: async () => ({
          Component: (await import('../features/profiles/ProfilesPage')).ProfilesPage,
        }),
      },
      { path: '/profiles/new', lazy: profileEditor },
      { path: '/profiles/:id', lazy: profileEditor },
      { path: '/commands', lazy: commands },
      { path: '/commands/:shell/:topic', lazy: commands },
      {
        path: '*',
        element: (
          <EmptyState
            icon="search"
            title="Página não encontrada"
            description="Use o menu para voltar ao Painel."
          />
        ),
      },
    ],
  },
  // Relatório fora do layout: página limpa para impressão/PDF.
  {
    path: '/executions/:id/report',
    HydrateFallback: PageLoader,
    lazy: async () => ({
      Component: (await import('../features/executions/ExecutionReportPage')).ExecutionReportPage,
    }),
  },
]);
