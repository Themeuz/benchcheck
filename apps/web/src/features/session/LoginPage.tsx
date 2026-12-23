import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError, errorMessage } from '../../shared/lib/api';
import { Button } from '../../shared/ui/Button';
import { ErrorNotice } from '../../shared/ui/Feedback';
import { TextField } from '../../shared/ui/Field';
import { AuthCard } from './AuthCard';
import { PasswordField } from './PasswordField';
import { safeNext, useCurrentUser, useLogin } from './api';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const me = useCurrentUser();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Já com sessão (ou no modo local, sem contas): não há o que fazer aqui.
  if (me.data)
    return <Navigate to={me.data.mustChangePassword ? '/account/password' : next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const session = await login.mutateAsync({ email, password }).catch(() => null);
    if (!session) {
      setPassword('');
      return;
    }
    navigate(session.mustChangePassword ? '/account/password' : next, { replace: true });
  };

  const rateLimited = login.error instanceof ApiError && login.error.status === 429;

  return (
    <AuthCard title="Entrar" description="Use o e-mail da empresa e a sua senha.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {login.error && (
          <ErrorNotice
            message={
              rateLimited
                ? 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.'
                : errorMessage(login.error)
            }
          />
        )}
        <TextField
          label="E-mail"
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="off"
          spellCheck={false}
          required
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          label="Senha"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          loading={login.isPending}
          disabled={!email.trim() || !password}
        >
          Entrar
        </Button>
        <p className="footnote text-center">
          Esqueceu a senha? Peça ao administrador uma senha provisória nova.
        </p>
      </form>
    </AuthCard>
  );
}
