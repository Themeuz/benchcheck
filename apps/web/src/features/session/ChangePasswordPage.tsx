import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ApiError, errorMessage } from '../../shared/lib/api';
import { cn } from '../../shared/lib/format';
import { Button, LinkButton } from '../../shared/ui/Button';
import { ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Icon } from '../../shared/ui/Icon';
import { useToast } from '../../shared/ui/Toast';
import { AuthCard } from './AuthCard';
import { PasswordField } from './PasswordField';
import { passwordHints } from './passwordHints';
import { isUnauthenticated, useChangePassword, useCurrentUser, useLogout } from './api';

/**
 * Troca da própria senha. Obrigatória no primeiro acesso (senha provisória);
 * depois, fica disponível no menu da conta.
 */
export function ChangePasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const me = useCurrentUser();
  const change = useChangePassword();
  const logout = useLogout();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');

  if (me.isPending) return <PageLoader />;
  if (isUnauthenticated(me.error))
    return <Navigate to="/login?next=%2Faccount%2Fpassword" replace />;
  if (me.error) return <ErrorNotice message={errorMessage(me.error)} />;
  // No modo local não há conta nem senha para trocar.
  if (me.data.mode === 'local') return <Navigate to="/" replace />;

  const forced = me.data.mustChangePassword;
  const hints = passwordHints(next);
  const mismatch = confirm.length > 0 && confirm !== next;
  const issue = (path: string) =>
    change.error instanceof ApiError
      ? (change.error.issues.find((i) => i.path === path)?.message ?? null)
      : null;
  const generalError =
    change.error && !issue('currentPassword') && !issue('newPassword')
      ? errorMessage(change.error)
      : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    const done = await change
      .mutateAsync({ currentPassword: current, newPassword: next })
      .catch(() => null);
    if (!done) return;
    toast.show('Senha alterada. As outras sessões foram encerradas.');
    navigate('/', { replace: true });
  };

  const leave = () =>
    logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });

  return (
    <AuthCard
      title={forced ? 'Crie a sua senha' : 'Trocar senha'}
      description={
        forced
          ? `Olá, ${me.data.name.split(' ')[0]}. Troque a senha provisória antes de continuar.`
          : 'Ao trocar, as sessões abertas em outros navegadores são encerradas.'
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {generalError && <ErrorNotice message={generalError} />}
        <PasswordField
          label={forced ? 'Senha provisória' : 'Senha atual'}
          autoComplete="current-password"
          required
          autoFocus
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={issue('currentPassword')}
        />
        <PasswordField
          label="Nova senha"
          autoComplete="new-password"
          required
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={issue('newPassword')}
        />
        <ul className="space-y-1" aria-label="Requisitos da senha">
          {hints.map((h) => (
            <li
              key={h.label}
              className={cn(
                'flex items-center gap-2 text-[13px]',
                h.ok ? 'text-done' : 'text-ink-3',
              )}
            >
              <Icon name={h.ok ? 'check' : 'info'} size={14} />
              <span>{h.label}</span>
              <span className="sr-only">{h.ok ? '(ok)' : '(pendente)'}</span>
            </li>
          ))}
          <li className="footnote pt-1">
            Evite palavras óbvias, o seu nome e o seu e-mail. Uma frase com palavras sem ligação
            funciona bem.
          </li>
        </ul>
        <PasswordField
          label="Repita a nova senha"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={mismatch ? 'As senhas não conferem.' : null}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          loading={change.isPending}
          disabled={!current || !next || mismatch || !hints.every((h) => h.ok)}
        >
          Salvar senha
        </Button>
        <div className="flex justify-center">
          {forced ? (
            <Button variant="plain" size="sm" onClick={leave} loading={logout.isPending}>
              Sair
            </Button>
          ) : (
            <LinkButton to="/" variant="plain" size="sm">
              Cancelar
            </LinkButton>
          )}
        </div>
      </form>
    </AuthCard>
  );
}
