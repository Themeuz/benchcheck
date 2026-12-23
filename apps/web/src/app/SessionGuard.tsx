import { Navigate, Outlet, useLocation } from 'react-router';
import { errorMessage } from '../shared/lib/api';
import { ErrorNotice, PageLoader } from '../shared/ui/Feedback';
import { sessionRedirect, useCurrentUser } from '../features/session/api';

/**
 * Porta de entrada das telas internas. Sem sessão, vai para o login; com senha provisória,
 * para a troca de senha. A permissão de verdade é checada no servidor: aqui só se decide
 * o que mostrar.
 */
export function SessionGuard() {
  const { pathname, search } = useLocation();
  const me = useCurrentUser();

  if (me.isPending) return <PageLoader />;
  const target = sessionRedirect({ me: me.data, error: me.error }, pathname + search);
  if (target) return <Navigate to={target} replace />;
  if (me.error)
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorNotice message={errorMessage(me.error)} />
      </div>
    );
  return <Outlet />;
}
