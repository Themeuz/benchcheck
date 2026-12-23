import { userRoleLabels, type UserDto, type UserRole } from '@benchcheck/contracts';
import { useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '../../shared/lib/api';
import { formatDateTime, formatRelative, initials } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Badge, EmptyState, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Segmented, TextField } from '../../shared/ui/Field';
import { Group } from '../../shared/ui/Group';
import { Icon } from '../../shared/ui/Icon';
import { Dialog, Sheet } from '../../shared/ui/Overlay';
import { useToast } from '../../shared/ui/Toast';
import { useCurrentUser } from '../session/api';
import {
  useCreateUser,
  useResetUserPassword,
  useRevokeUserSessions,
  useSetUserActive,
  useUpdateUser,
  useUsers,
  userBadges,
} from './api';

const roleOptions = (['junior', 'pleno', 'admin'] as const).map((value) => ({
  value,
  label: userRoleLabels[value],
}));

const roleDescriptions: Record<UserRole, string> = {
  junior: 'Abre e executa atendimentos, consulta perfis e comandos.',
  pleno: 'Também cria e edita perfis de empresas, exclui e reabre atendimentos.',
  admin: 'Controle total: contas, cargos, senhas e auditoria.',
};

/** Aba Usuários: só o administrador cria e configura contas. Não há autocadastro. */
export function UsersPage() {
  const me = useCurrentUser();
  const users = useUsers(me.data?.mode === 'account');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ name: string; password: string } | null>(null);

  // No modo local ainda não existe conta: explica como criar a primeira em vez de mostrar o erro.
  if (me.data?.mode === 'local') {
    return (
      <EmptyState
        icon="user"
        title="Ainda não há contas"
        description="Enquanto nenhuma conta existir, o sistema abre sem login neste computador. Para criar o primeiro administrador, rode pnpm user:create-admin no terminal do servidor e entre com a conta. Depois disso, as outras contas são criadas aqui."
      />
    );
  }
  if (users.isPending) return <PageLoader />;
  if (users.error) return <ErrorNotice message={errorMessage(users.error)} />;

  const now = new Date();
  const editing = users.data.find((u) => u.id === editingId) ?? null;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="title-large">Usuários</h1>
          <p className="mt-1 text-ink-2">
            Contas de acesso. Toda conta nova entra como {userRoleLabels.junior}, a menos que você
            escolha outro cargo.
          </p>
        </div>
        <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
          Nova conta
        </Button>
      </header>

      <Group header={`${users.data.length} ${users.data.length === 1 ? 'conta' : 'contas'}`}>
        {users.data.map((u) => {
          const badges = userBadges(u, now);
          const isMe = u.id === me.data?.id;
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => setEditingId(u.id)}
              className="relative flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors after:absolute after:right-0 after:bottom-0 after:left-[60px] after:h-px after:bg-hairline after:content-[''] last:after:hidden hover:bg-fill/60"
            >
              <span
                className={
                  'flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ' +
                  (u.status === 'disabled' ? 'bg-fill text-ink-3' : 'bg-action-soft text-action')
                }
              >
                {initials(u.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[14px] font-medium">{u.name}</span>
                  {isMe && <Badge tone="action">Você</Badge>}
                  {badges.map((b) => (
                    <Badge key={b.label} tone={b.tone}>
                      {b.label}
                    </Badge>
                  ))}
                </span>
                <span className="footnote block truncate">
                  {u.email} ·{' '}
                  {u.lastLoginAt ? `entrou ${formatRelative(u.lastLoginAt)}` : 'nunca entrou'}
                </span>
              </span>
              <span className="hidden text-[13px] text-ink-2 sm:block">
                {userRoleLabels[u.role]}
              </span>
              <Icon name="chevronRight" size={16} className="shrink-0 text-ink-3" />
            </button>
          );
        })}
      </Group>

      <CreateUserDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(name, password) => {
          setCreating(false);
          setRevealed({ name, password });
        }}
      />
      {editing && (
        <EditUserSheet
          user={editing}
          isMe={editing.id === me.data?.id}
          onClose={() => setEditingId(null)}
          onPasswordReset={(password) => setRevealed({ name: editing.name, password })}
        />
      )}
      <TemporaryPasswordDialog value={revealed} onClose={() => setRevealed(null)} />
    </div>
  );
}

function fieldIssue(error: unknown, path: string): string | null {
  return error instanceof ApiError
    ? (error.issues.find((i) => i.path === path)?.message ?? null)
    : null;
}

function CreateUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (name: string, temporaryPassword: string) => void;
}) {
  const create = useCreateUser();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('junior');

  const close = () => {
    create.reset();
    setName('');
    setEmail('');
    setRole('junior');
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await create.mutateAsync({ name, email, role }).catch(() => null);
    if (!result) return;
    onCreated(result.user.name, result.temporaryPassword);
    setName('');
    setEmail('');
    setRole('junior');
    create.reset();
  };

  const nameError = fieldIssue(create.error, 'name');
  const emailError = fieldIssue(create.error, 'email');
  const general = create.error && !nameError && !emailError ? errorMessage(create.error) : null;

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Nova conta"
      wide
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="create-user"
            loading={create.isPending}
            disabled={!name.trim() || !email.trim()}
          >
            Criar conta
          </Button>
        </>
      }
    >
      <form id="create-user" onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-[14px] text-ink-2">
          O sistema gera uma senha provisória, que aparece uma única vez. A pessoa troca a senha no
          primeiro acesso.
        </p>
        {general && <ErrorNotice message={general} />}
        <TextField
          label="Nome"
          autoFocus
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={nameError}
        />
        <TextField
          label="E-mail da empresa"
          type="email"
          required
          autoCapitalize="off"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={emailError}
        />
        <RolePicker value={role} onChange={setRole} />
      </form>
    </Dialog>
  );
}

function RolePicker({ value, onChange }: { value: UserRole; onChange: (r: UserRole) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-medium text-ink-2">Cargo</p>
      <Segmented<UserRole>
        value={value}
        options={roleOptions}
        onChange={onChange}
        ariaLabel="Cargo"
      />
      <p className="footnote">{roleDescriptions[value]}</p>
    </div>
  );
}

function EditUserSheet({
  user,
  isMe,
  onClose,
  onPasswordReset,
}: {
  user: UserDto;
  isMe: boolean;
  onClose: () => void;
  onPasswordReset: (password: string) => void;
}) {
  const toast = useToast();
  const update = useUpdateUser();
  const setActive = useSetUserActive();
  const reset = useResetUserPassword();
  const revoke = useRevokeUserSessions();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<UserRole>(user.role);
  const [confirm, setConfirm] = useState<'reset' | 'disable' | 'revoke' | null>(null);

  const changes = {
    ...(name.trim() !== user.name ? { name } : {}),
    ...(email.trim().toLowerCase() !== user.email ? { email } : {}),
    ...(role !== user.role ? { role } : {}),
  };
  const dirty = Object.keys(changes).length > 0;
  const actionError = [setActive.error, reset.error, revoke.error].find(Boolean);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const done = await update.mutateAsync({ id: user.id, changes }).catch(() => null);
    if (done)
      toast.show(
        role !== user.role
          ? 'Cargo alterado. As sessões da pessoa foram encerradas.'
          : 'Conta atualizada.',
      );
  };

  const runConfirmed = async () => {
    const kind = confirm;
    setConfirm(null);
    if (kind === 'reset') {
      const result = await reset.mutateAsync(user.id).catch(() => null);
      if (result) onPasswordReset(result.temporaryPassword);
    } else if (kind === 'disable') {
      const result = await setActive.mutateAsync({ id: user.id, active: false }).catch(() => null);
      if (result) toast.show('Conta desativada.');
    } else if (kind === 'revoke') {
      const ok = await revoke
        .mutateAsync(user.id)
        .then(() => true)
        .catch(() => false);
      if (ok) toast.show('Sessões encerradas.');
    }
  };

  const enable = async () => {
    const result = await setActive.mutateAsync({ id: user.id, active: true }).catch(() => null);
    if (result) toast.show('Conta reativada.');
  };

  const confirmCopy = {
    reset: {
      title: 'Gerar senha provisória nova?',
      body: 'A senha atual deixa de funcionar e as sessões abertas são encerradas. A pessoa precisará trocar a senha no próximo acesso.',
      action: 'Gerar senha',
    },
    disable: {
      title: `Desativar a conta de ${user.name}?`,
      body: 'A pessoa não consegue mais entrar e as sessões abertas são encerradas. O histórico dos atendimentos continua intacto e você pode reativar depois.',
      action: 'Desativar',
    },
    revoke: {
      title: 'Encerrar as sessões?',
      body: 'A pessoa sai de todos os navegadores e precisa entrar de novo. A senha continua a mesma.',
      action: 'Encerrar sessões',
    },
  } as const;

  return (
    <Sheet
      open
      onClose={onClose}
      title={user.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="edit-user"
            disabled={!dirty}
            loading={update.isPending}
          >
            Salvar
          </Button>
        </>
      }
    >
      <form id="edit-user" onSubmit={save} className="space-y-6" noValidate>
        {update.error &&
          !fieldIssue(update.error, 'name') &&
          !fieldIssue(update.error, 'email') && (
            <ErrorNotice message={errorMessage(update.error)} />
          )}
        <div className="space-y-4">
          <TextField
            label="Nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldIssue(update.error, 'name')}
          />
          <TextField
            label="E-mail da empresa"
            type="email"
            autoCapitalize="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldIssue(update.error, 'email')}
          />
          <RolePicker value={role} onChange={setRole} />
          {role !== user.role && (
            <p className="footnote">Ao salvar, as sessões abertas da pessoa são encerradas.</p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-control bg-fill px-4 py-3 text-[13px]">
          <div>
            <dt className="text-ink-3">Criada em</dt>
            <dd>{formatDateTime(user.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Último acesso</dt>
            <dd>{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Nunca entrou'}</dd>
          </div>
        </dl>
      </form>

      <section className="mt-8 space-y-3">
        <h3 className="text-[13px] font-medium text-ink-2">Acesso</h3>
        {actionError && <ErrorNotice message={errorMessage(actionError)} />}
        <div className="flex flex-col items-start gap-1">
          {user.status === 'active' && (
            <>
              <Button
                variant="plain"
                icon="key"
                onClick={() => setConfirm('reset')}
                loading={reset.isPending}
              >
                Gerar senha provisória nova
              </Button>
              <Button
                variant="plain"
                icon="lock"
                onClick={() => setConfirm('revoke')}
                loading={revoke.isPending}
              >
                Encerrar sessões
              </Button>
            </>
          )}
          {user.status === 'active' && !isMe && (
            <Button
              variant="destructive"
              icon="stop"
              onClick={() => setConfirm('disable')}
              loading={setActive.isPending}
            >
              Desativar conta
            </Button>
          )}
          {user.status === 'disabled' && (
            <Button variant="plain" icon="play" onClick={enable} loading={setActive.isPending}>
              Reativar conta
            </Button>
          )}
          {isMe && (
            <p className="footnote pt-1">
              Você não pode desativar a própria conta. Para trocar a sua senha, use o menu da conta.
            </p>
          )}
        </div>
      </section>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? confirmCopy[confirm].title : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
            <Button
              variant={confirm === 'disable' ? 'destructive' : 'primary'}
              onClick={runConfirmed}
            >
              {confirm ? confirmCopy[confirm].action : ''}
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-2">{confirm ? confirmCopy[confirm].body : ''}</p>
      </Dialog>
    </Sheet>
  );
}

/** Mostra a senha provisória uma única vez, para o administrador entregar à pessoa. */
function TemporaryPasswordDialog({
  value,
  onClose,
}: {
  value: { name: string; password: string } | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value.password);
      toast.show('Senha copiada.');
    } catch {
      toast.show('Não foi possível copiar. Selecione e copie manualmente.', 'error');
    }
  };
  return (
    <Dialog
      open={value !== null}
      onClose={onClose}
      title="Senha provisória"
      footer={
        <Button variant="primary" onClick={onClose}>
          Pronto
        </Button>
      }
    >
      <p className="text-[14px] text-ink-2">
        Entregue esta senha a {value?.name} pessoalmente. Ela aparece só agora e precisa ser trocada
        no primeiro acesso.
      </p>
      <div className="mt-4 flex items-center gap-2 rounded-control bg-fill px-4 py-3">
        <code className="flex-1 font-mono text-[16px] tracking-wide break-all select-all">
          {value?.password}
        </code>
        <Button variant="ghost" size="sm" icon="copy" aria-label="Copiar senha" onClick={copy} />
      </div>
      <p className="footnote mt-3">
        Não envie por e-mail nem por mensagem. Se perder, gere uma nova pela conta da pessoa.
      </p>
    </Dialog>
  );
}
