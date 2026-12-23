import type { Permission } from '@benchcheck/contracts';
import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router';
import { PageLoader } from '../shared/ui/Feedback';
import { Layout } from './Layout';
import { RequirePermission } from './RequirePermission';
import { SessionGuard } from './SessionGuard';

/** Tela baixada sob demanda e mostrada só para quem tem a permissão. */
const guarded = (permission: Permission, load: () => Promise<ComponentType>) => async () => {
  const Page = await load();
  return {
    Component: () => (
      <RequirePermission permission={permission}>
        <Page />
      </RequirePermission>
    ),
  };
};

// Cada tela é baixada só quando aberta, para o app iniciar mais rápido.
const commands = async () => ({
  Component: (await import('../features/commands/CommandsPage')).CommandsPage,
});
const profileEditor = guarded(
  'profiles:manage',
  async () => (await import('../features/profiles/ProfileEditorPage')).ProfileEditorPage,
);

export const router = createBrowserRouter([
  // Telas públicas: entrar e trocar a senha (esta confere a sessão por conta própria).
  {
    path: '/login',
    HydrateFallback: PageLoader,
    lazy: async () => ({ Component: (await import('../features/session/LoginPage')).LoginPage }),
  },
  {
    path: '/account/password',
    HydrateFallback: PageLoader,
    lazy: async () => ({
      Component: (await import('../features/session/ChangePasswordPage')).ChangePasswordPage,
    }),
  },
  {
    element: <SessionGuard />,
    HydrateFallback: PageLoader,
    children: [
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
            lazy: guarded(
              'profiles:manage',
              async () => (await import('../features/profiles/ProfilesPage')).ProfilesPage,
            ),
          },
          {
            path: '/users',
            lazy: guarded(
              'users:manage',
              async () => (await import('../features/users/UsersPage')).UsersPage,
            ),
          },
          { path: '/profiles/new', lazy: profileEditor },
          { path: '/profiles/:id', lazy: profileEditor },
          { path: '/commands', lazy: commands },
          { path: '/commands/:shell/:topic', lazy: commands },
          // 404 baixado só quando alguém cai num endereço inexistente.
          {
            path: '*',
            lazy: async () => ({ Component: (await import('./NotFoundPage')).NotFoundPage }),
          },
        ],
      },
      // Relatório fora do layout: página limpa para impressão/PDF.
      {
        path: '/executions/:id/report',
        HydrateFallback: PageLoader,
        lazy: async () => ({
          Component: (await import('../features/executions/ExecutionReportPage'))
            .ExecutionReportPage,
        }),
      },
    ],
  },
]);
