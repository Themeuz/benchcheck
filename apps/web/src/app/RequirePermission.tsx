import type { Permission } from '@benchcheck/contracts';
import type { ReactNode } from 'react';
import { useCan } from '../features/session/api';
import { LinkButton } from '../shared/ui/Button';
import { EmptyState } from '../shared/ui/Feedback';

/** Mostra a tela só para quem tem a permissão; para os demais, explica sem quebrar. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const allowed = useCan(permission);
  if (allowed) return children;
  return (
    <EmptyState
      icon="lock"
      title="Sem acesso a esta área"
      description="O seu cargo não permite abrir esta página. Se precisar, fale com o administrador."
      action={
        <LinkButton to="/" variant="primary">
          Ir para o painel
        </LinkButton>
      }
    />
  );
}
