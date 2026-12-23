import {
  DomainError,
  normalizeEmail,
  UserAccount,
  validateEmail,
  validatePassword,
} from '../../domain';
import type {
  AuditLog,
  AuthSettings,
  Clock,
  IdGenerator,
  PasswordHasher,
  UserRepository,
} from '../ports';

export interface CreateFirstAdminInput {
  name: string;
  email: string;
  /** Digitada no terminal pela própria pessoa; nunca passa por arquivo, log ou chat. */
  password: string;
}

interface Deps {
  users: UserRepository;
  hasher: PasswordHasher;
  audit: AuditLog;
  clock: Clock;
  ids: IdGenerator;
  auth: AuthSettings;
}

/**
 * Cria o primeiro administrador pelo terminal, com a senha escolhida pela pessoa.
 * Só funciona enquanto não existe nenhum administrador ativo: depois disso,
 * contas novas nascem pela aba Usuários, criadas por um administrador logado.
 */
export class CreateFirstAdmin {
  constructor(private readonly deps: Deps) {}

  async execute(input: CreateFirstAdminInput): Promise<UserAccount> {
    const { users, hasher, audit, clock, ids, auth } = this.deps;

    if ((await users.countActiveAdmins()) > 0)
      throw DomainError.rule(
        'Já existe um administrador ativo. Contas novas são criadas pela aba Usuários.',
      );

    const emailIssues = validateEmail(input.email, auth.allowedEmailDomains);
    if (emailIssues.length)
      throw DomainError.validation(emailIssues.map((message) => ({ path: 'email', message })));

    const passwordIssues = validatePassword(input.password, {
      email: input.email,
      name: input.name,
    });
    if (passwordIssues.length)
      throw DomainError.validation(
        passwordIssues.map((message) => ({ path: 'password', message })),
      );

    if (await users.findByEmail(normalizeEmail(input.email)))
      throw DomainError.conflict('Já existe uma conta com este e-mail.');

    const now = clock.now();
    const hash = await hasher.hash(input.password);
    const account = UserAccount.create({
      id: ids.next(),
      email: input.email,
      name: input.name,
      role: 'admin',
      temporaryPasswordHash: hash,
      allowedDomains: auth.allowedEmailDomains,
      now,
    });
    // A senha foi escolhida pela própria pessoa: não é provisória.
    account.changePassword(hash, now);

    await users.save(account);
    await audit.append(
      {
        actorId: null,
        action: 'user.created',
        targetType: 'user',
        targetId: account.id,
        detail: { role: 'admin', via: 'terminal' },
      },
      now,
    );
    return account;
  }
}
