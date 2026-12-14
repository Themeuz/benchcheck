import { createBrowserRouter } from 'react-router';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ExecutionReportPage } from '../features/executions/ExecutionReportPage';
import { ExecutionRunPage } from '../features/executions/ExecutionRunPage';
import { ExecutionsPage } from '../features/executions/ExecutionsPage';
import { NewExecutionPage } from '../features/executions/NewExecutionPage';
import { ProfileEditorPage } from '../features/profiles/ProfileEditorPage';
import { ProfilesPage } from '../features/profiles/ProfilesPage';
import { EmptyState } from '../shared/ui/Feedback';
import { Layout } from './Layout';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/executions', element: <ExecutionsPage /> },
      { path: '/executions/new', element: <NewExecutionPage /> },
      { path: '/executions/:id', element: <ExecutionRunPage /> },
      { path: '/profiles', element: <ProfilesPage /> },
      { path: '/profiles/new', element: <ProfileEditorPage /> },
      { path: '/profiles/:id', element: <ProfileEditorPage /> },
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
  { path: '/executions/:id/report', element: <ExecutionReportPage /> },
]);
