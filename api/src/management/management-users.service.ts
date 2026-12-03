import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  type RoleCode,
  type UserStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { PresenceEventsService } from '../auth/presence-events.service.js';
import {
  INVITATION_LIFETIME_HOURS,
  createOpaqueToken,
  tokenHash,
  validFullName,
} from '../auth/auth.security.js';
import {
  type FieldErrors,
  type JsonBody,
  addFieldError,
  normalizeSearch,
  parseBigIntId,
  parseManagementPagination,
  throwIfValidationErrors,
} from './editorial-validation.js';

export type ManagedRoleCode = 'editor' | 'moderator' | 'coadmin' | 'admin';
export type PresenceStatus = 'online' | 'idle' | 'offline';
export type PresenceLabel = 'Online agora' | 'Ausente' | 'Offline';

export type UserPresenceSummary = {
  status: PresenceStatus;
  label: PresenceLabel;
  lastActivityAt: string | null;
};

export type SerializedUser = {
  id: string;
  username: string | null;
  realName: string;
  email: string;
  avatarUrl: string | null;
  status: UserStatus;
  roles: ManagedRoleCode[];
  presence: UserPresenceSummary;
  pendingInvitation: {
    expiresAt: string;
    createdAt: string;
  } | null;
  createdAt: string;
  activatedAt: string | null;
  blockedAt: string | null;
  removedAt: string | null;
};

export type SerializedAuditEvent = {
  id: string;
  actorUserId: string | null;
  actor: {
    id: string;
    username: string | null;
    realName: string;
    email: string;
  } | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  occurredAt: string;
  requestId: string | null;
  summary: string;
  changes: unknown;
  reason: string | null;
};

const ALLOWED_ROLES: readonly ManagedRoleCode[] = [
  'editor',
  'moderator',
  'coadmin',
  'admin',
];
const ROLE_ORDER: Record<ManagedRoleCode, number> = {
  editor: 0,
  moderator: 1,
  coadmin: 2,
  admin: 3,
};
const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userDetailInclude = {
  roles: { include: { role: true } },
  invitations: {
    where: { usedAt: null, revokedAt: null },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
  },
  sessions: {
    where: { revokedAt: null },
    orderBy: { lastActivityAt: 'desc' as const },
  },
} as const;

type UserDetailRecord = Prisma.UserGetPayload<{
  include: typeof userDetailInclude;
}>;

const auditEventInclude = {
  actor: {
    select: {
      id: true,
      username: true,
      realName: true,
      email: true,
    },
  },
} as const;

type AuditEventRecord = Prisma.AuditEventGetPayload<{
  include: typeof auditEventInclude;
}>;

export function normalizeInviteEmail(raw: unknown, errors: FieldErrors): string {
  if (typeof raw !== 'string') {
    addFieldError(errors, 'email', 'Informe um endereço de e-mail válido.');
    return '';
  }
  const normalized = raw.trim().toLocaleLowerCase('pt-BR');
  if (
    !normalized ||
    normalized.length > 254 ||
    !EMAIL_PATTERN.test(normalized)
  ) {
    addFieldError(errors, 'email', 'Informe um endereço de e-mail válido.');
    return '';
  }
  return normalized;
}

export function normalizeInviteRealName(
  raw: unknown,
  errors: FieldErrors,
): string {
  if (typeof raw !== 'string') {
    addFieldError(errors, 'realName', 'Informe entre 2 e 130 caracteres.');
    return '';
  }
  const normalized = raw.trim().replace(/\s+/g, ' ').normalize('NFC');
  if (!validFullName(normalized)) {
    addFieldError(errors, 'realName', 'Informe entre 2 e 130 caracteres.');
    return '';
  }
  return normalized;
}

export function parseRolesList(
  raw: unknown,
  errors: FieldErrors,
): ManagedRoleCode[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    addFieldError(errors, 'roles', 'Selecione um papel de acesso.');
    return [];
  }
  const unique = new Set<ManagedRoleCode>();
  for (const item of raw) {
    if (
      typeof item !== 'string' ||
      !ALLOWED_ROLES.includes(item as ManagedRoleCode)
    ) {
      addFieldError(
        errors,
        'roles',
        'Papel inválido. Use apenas editor, moderator, coadmin ou admin.',
      );
      return [];
    }
    unique.add(item as ManagedRoleCode);
  }
  if (unique.size > 1) {
    addFieldError(errors, 'roles', 'Selecione apenas um papel de acesso.');
    return [];
  }
  return [...unique];
}

export function assertRoleAssignmentAllowed(
  actorRoles: readonly string[],
  targetRoles: readonly ManagedRoleCode[],
): void {
  if (targetRoles.includes('admin')) {
    throw new ForbiddenException({
      code: 'ADMIN_ROLE_RESTRICTED',
      message:
        'Apenas uma conta administrador pode existir e ela é criada exclusivamente pelo bootstrap.',
    });
  }
  if (!actorRoles.includes('admin') && targetRoles.includes('coadmin')) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_ROLE_HIERARCHY',
      message:
        'Apenas o administrador principal pode nomear ou alterar Co-admins.',
    });
  }
}

export function assertCanManageTargetUser(
  actorRoles: readonly string[],
  targetUserRoles: readonly string[],
): void {
  if (
    !actorRoles.includes('admin') &&
    (targetUserRoles.includes('coadmin') || targetUserRoles.includes('admin'))
  ) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_ROLE_HIERARCHY',
      message: 'Você só pode gerenciar contas de cargos inferiores ao seu.',
    });
  }
}

export function computeUserPresence(
  sessions: ReadonlyArray<{
    revokedAt: Date | null;
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
    lastActivityAt: Date;
  }>,
  userLastActivityAt: Date | null,
  now: Date = new Date(),
): UserPresenceSummary {
  const validSessions = sessions.filter(
    (s) =>
      s.revokedAt === null &&
      s.idleExpiresAt > now &&
      s.absoluteExpiresAt > now,
  );
  const latestSessionActivity = validSessions.reduce<Date | null>(
    (latest, session) =>
      !latest || session.lastActivityAt > latest
        ? session.lastActivityAt
        : latest,
    null,
  );
  const referenceActivity =
    latestSessionActivity && userLastActivityAt
      ? latestSessionActivity > userLastActivityAt
        ? latestSessionActivity
        : userLastActivityAt
      : (latestSessionActivity ?? userLastActivityAt ?? null);

  if (validSessions.length === 0) {
    return {
      status: 'offline',
      label: 'Offline',
      lastActivityAt: referenceActivity
        ? referenceActivity.toISOString()
        : null,
    };
  }

  const activityForWindow = latestSessionActivity ?? referenceActivity;
  if (
    activityForWindow &&
    now.getTime() - activityForWindow.getTime() <= ONLINE_WINDOW_MS
  ) {
    return {
      status: 'online',
      label: 'Online agora',
      lastActivityAt: (referenceActivity ?? activityForWindow).toISOString(),
    };
  }

  return {
    status: 'idle',
    label: 'Ausente',
    lastActivityAt: referenceActivity ? referenceActivity.toISOString() : null,
  };
}

export function buildInvitationUrl(rawToken: string): string {
  const origin = (
    process.env.MANAGEMENT_ORIGIN || 'http://localhost:4175'
  ).replace(/\/$/, '');
  return `${origin}/gestao/convite/aceitar#token=${rawToken}`;
}

export function buildPasswordResetUrl(rawToken: string): string {
  const origin = (
    process.env.MANAGEMENT_ORIGIN || 'http://localhost:4175'
  ).replace(/\/$/, '');
  return `${origin}/gestao/senha/redefinir#token=${rawToken}`;
}

function serializeUser(
  user: UserDetailRecord,
  now: Date = new Date(),
): SerializedUser {
  const roles = user.roles
    .map((entry) => entry.role.code as ManagedRoleCode)
    .filter((code) => ALLOWED_ROLES.includes(code))
    .sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);

  const activeInvitation = user.invitations.find(
    (inv) =>
      inv.usedAt === null && inv.revokedAt === null && inv.expiresAt > now,
  );

  let effectiveStatus: UserStatus = user.status;
  if (user.status === 'pending_invitation' && !activeInvitation) {
    const latestPending = user.invitations[0];
    if (latestPending && latestPending.expiresAt <= now) {
      effectiveStatus = 'invitation_expired';
    }
  }

  return {
    id: user.id.toString(),
    username: user.username,
    realName: user.realName,
    email: user.email,
    avatarUrl: user.avatarMediaId
      ? `/api/v1/management/media/${user.avatarMediaId.toString()}`
      : null,
    status: effectiveStatus,
    roles,
    presence: computeUserPresence(user.sessions, user.lastActivityAt, now),
    pendingInvitation: activeInvitation
      ? {
          expiresAt: activeInvitation.expiresAt.toISOString(),
          createdAt: activeInvitation.createdAt.toISOString(),
        }
      : null,
    createdAt: user.createdAt.toISOString(),
    activatedAt: user.activatedAt ? user.activatedAt.toISOString() : null,
    blockedAt: user.blockedAt ? user.blockedAt.toISOString() : null,
    removedAt: user.removedAt ? user.removedAt.toISOString() : null,
  };
}

function serializeAuditEvent(event: AuditEventRecord): SerializedAuditEvent {
  return {
    id: event.id.toString(),
    actorUserId: event.actorUserId ? event.actorUserId.toString() : null,
    actor: event.actor
      ? {
          id: event.actor.id.toString(),
          username: event.actor.username,
          realName: event.actor.realName,
          email: event.actor.email,
        }
      : null,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId ? event.resourceId.toString() : null,
    occurredAt: event.occurredAt.toISOString(),
    requestId: event.requestId,
    summary: event.summary,
    changes: event.changes ?? null,
    reason: event.reason,
  };
}

@Injectable()
export class ManagementUsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly presenceEvents?: PresenceEventsService,
  ) {}

  private async expireOverduePendingInvitations(now: Date): Promise<void> {
    await this.prisma.user.updateMany({
      where: {
        status: 'pending_invitation',
        invitations: {
          none: {
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        },
      },
      data: { status: 'invitation_expired' },
    });
  }

  private async loadUserOrThrow(
    id: bigint,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<UserDetailRecord> {
    const user = await tx.user.findUnique({
      where: { id },
      include: userDetailInclude,
    });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Conta não encontrada.',
      });
    }
    return user;
  }

  private async resolveRoleIds(
    tx: Prisma.TransactionClient,
    roles: ManagedRoleCode[],
  ): Promise<bigint[]> {
    const ids: bigint[] = [];
    for (const code of roles) {
      const role = await tx.role.upsert({
        where: { code: code as RoleCode },
        update: {},
        create: { code: code as RoleCode },
      });
      ids.push(role.id);
    }
    return ids;
  }

  async list() {
    const now = new Date();
    await this.expireOverduePendingInvitations(now);
    const users = await this.prisma.user.findMany({
      include: userDetailInclude,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return {
      data: users.map((user) => serializeUser(user, now)),
    };
  }

  async getById(rawId: string) {
    const id = parseBigIntId(rawId, 'user');
    const now = new Date();
    await this.expireOverduePendingInvitations(now);
    const user = await this.loadUserOrThrow(id);
    return {
      data: serializeUser(user, now),
    };
  }

  async getPresence(rawId: string) {
    const id = parseBigIntId(rawId, 'user');
    const now = new Date();
    const user = await this.loadUserOrThrow(id);
    const presence = computeUserPresence(
      user.sessions,
      user.lastActivityAt,
      now,
    );
    return {
      data: {
        userId: user.id.toString(),
        ...presence,
      },
    };
  }

  async create(
    actorUserId: bigint,
    actorRoles: readonly string[],
    body: JsonBody,
  ) {
    const errors: FieldErrors = {};
    const realName = normalizeInviteRealName(body.realName, errors);
    const email = normalizeInviteEmail(body.email, errors);
    const roles = parseRolesList(body.roles, errors);
    throwIfValidationErrors(errors);
    assertRoleAssignmentAllowed(actorRoles, roles);

    const rawToken = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + INVITATION_LIFETIME_HOURS * 60 * 60 * 1000,
    );

    const createdId = await this.prisma.$transaction(async (tx) => {
      const existingEmail = await tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingEmail) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_REGISTERED',
          message: 'Já existe uma conta cadastrada com este e-mail.',
        });
      }

      const roleIds = await this.resolveRoleIds(tx, roles);
      const user = await tx.user.create({
        data: {
          realName,
          email,
          status: 'pending_invitation',
          roles: {
            create: roleIds.map((roleId) => ({ roleId })),
          },
        },
      });

      await tx.invitation.create({
        data: {
          userId: user.id,
          tokenHash: tokenHash(rawToken),
          expiresAt,
          createdByUserId: actorUserId,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.invited',
          resourceType: 'user',
          resourceId: user.id,
          summary: `Convite emitido para "${user.realName}" (${user.email}) com papéis: ${roles.join(', ')}.`,
          changes: { roles, expiresAt: expiresAt.toISOString() },
        },
      });

      return user.id;
    });

    const user = await this.loadUserOrThrow(createdId);
    this.presenceEvents?.emit('user_created');
    return {
      data: {
        user: serializeUser(user, now),
        invitationUrl: buildInvitationUrl(rawToken),
      },
    };
  }

  async updateRoles(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
    body: JsonBody,
  ) {
    const id = parseBigIntId(rawId, 'user');
    const errors: FieldErrors = {};
    const roles = parseRolesList(body.roles, errors);
    throwIfValidationErrors(errors);

    if (actorUserId === id) {
      throw new ConflictException({
        code: 'CANNOT_MODIFY_SELF',
        message: 'Você não pode remover/alterar o papel da sua própria conta.',
      });
    }

    assertRoleAssignmentAllowed(actorRoles, roles);

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status === 'removed') {
        throw new ConflictException({
          code: 'USER_ALREADY_REMOVED',
          message: 'Não é possível alterar papéis de uma conta removida.',
        });
      }

      const previousRoles = current.roles
        .map((r) => r.role.code as ManagedRoleCode)
        .sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);

      const roleIds = await this.resolveRoleIds(tx, roles);
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: roleIds.map((roleId) => ({ userId: id, roleId })),
        skipDuplicates: true,
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.roles_updated',
          resourceType: 'user',
          resourceId: id,
          summary: `Papéis de "${current.realName}" atualizados para: ${roles.join(', ')}.`,
          changes: { previousRoles, roles },
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('roles_updated');
    return {
      data: serializeUser(updated, now),
    };
  }

  async block(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    if (actorUserId === id) {
      throw new ConflictException({
        code: 'CANNOT_MODIFY_SELF',
        message: 'Você não pode bloquear ou remover a sua própria conta.',
      });
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status === 'removed') {
        throw new ConflictException({
          code: 'USER_ALREADY_REMOVED',
          message: 'Esta conta já foi removida.',
        });
      }
      if (current.status === 'blocked') {
        throw new ConflictException({
          code: 'USER_ALREADY_BLOCKED',
          message: 'Esta conta já está bloqueada.',
        });
      }

      await tx.user.update({
        where: { id },
        data: {
          status: 'blocked',
          blockedAt: now,
        },
      });

      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: {
          revokedAt: now,
          revocationReason: 'account_blocked',
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.blocked',
          resourceType: 'user',
          resourceId: id,
          summary: `Conta de "${current.realName}" (${current.email}) bloqueada e sessões revogadas.`,
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('user_blocked');
    return {
      data: serializeUser(updated, now),
    };
  }

  async unblock(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status !== 'blocked') {
        throw new ConflictException({
          code: 'USER_NOT_BLOCKED',
          message: 'Somente contas bloqueadas podem ser desbloqueadas.',
        });
      }

      const nextStatus: UserStatus = current.activatedAt
        ? 'active'
        : 'pending_invitation';

      await tx.user.update({
        where: { id },
        data: {
          status: nextStatus,
          blockedAt: null,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.unblocked',
          resourceType: 'user',
          resourceId: id,
          summary: `Conta de "${current.realName}" (${current.email}) desbloqueada.`,
          changes: { status: nextStatus },
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('user_unblocked');
    return {
      data: serializeUser(updated, now),
    };
  }

  async resendInvitation(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    const rawToken = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + INVITATION_LIFETIME_HOURS * 60 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (
        current.status !== 'pending_invitation' &&
        current.status !== 'invitation_expired'
      ) {
        throw new ConflictException({
          code: 'INVITATION_NOT_RESENDABLE',
          message:
            'Somente contas com convite pendente ou expirado podem receber reenvio de convite.',
        });
      }

      await tx.invitation.updateMany({
        where: { userId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.invitation.create({
        data: {
          userId: id,
          tokenHash: tokenHash(rawToken),
          expiresAt,
          createdByUserId: actorUserId,
        },
      });

      if (current.status !== 'pending_invitation') {
        await tx.user.update({
          where: { id },
          data: { status: 'pending_invitation' },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.invitation_resent',
          resourceType: 'user',
          resourceId: id,
          summary: `Novo convite emitido para "${current.realName}" (${current.email}).`,
          changes: { expiresAt: expiresAt.toISOString() },
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('user_invitation_resent');
    return {
      data: {
        user: serializeUser(updated, now),
        invitationUrl: buildInvitationUrl(rawToken),
      },
    };
  }

  async cancelInvitation(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status !== 'pending_invitation') {
        throw new ConflictException({
          code: 'INVITATION_NOT_PENDING',
          message: 'Não há convite pendente ativo para cancelar nesta conta.',
        });
      }

      await tx.invitation.updateMany({
        where: { userId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id },
        data: { status: 'invitation_expired' },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.invitation_cancelled',
          resourceType: 'user',
          resourceId: id,
          summary: `Convite pendente de "${current.realName}" (${current.email}) cancelado.`,
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('user_invitation_cancelled');
    return {
      data: serializeUser(updated, now),
    };
  }

  async resetPassword(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    const rawToken = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + INVITATION_LIFETIME_HOURS * 60 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status === 'removed') {
        throw new ConflictException({
          code: 'USER_ALREADY_REMOVED',
          message: 'Não é possível redefinir a senha de uma conta removida.',
        });
      }

      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: {
          revokedAt: now,
          revocationReason: 'password_reset',
        },
      });

      await tx.invitation.updateMany({
        where: { userId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id },
        data: {
          passwordHash: null,
        },
      });

      await tx.invitation.create({
        data: {
          userId: id,
          tokenHash: tokenHash(rawToken),
          expiresAt,
          createdByUserId: actorUserId,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.password_reset',
          resourceType: 'user',
          resourceId: id,
          summary: `Redefinição de credenciais emitida para "${current.realName}" (${current.email}).`,
          changes: { expiresAt: expiresAt.toISOString() },
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('password_reset_issued');
    return {
      data: {
        user: serializeUser(updated, now),
        invitationUrl: buildPasswordResetUrl(rawToken),
      },
    };
  }

  async remove(
    actorUserId: bigint,
    actorRoles: readonly string[],
    rawId: string,
  ) {
    const id = parseBigIntId(rawId, 'user');
    if (actorUserId === id) {
      throw new ConflictException({
        code: 'CANNOT_MODIFY_SELF',
        message: 'Você não pode bloquear ou remover a sua própria conta.',
      });
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadUserOrThrow(id, tx);
      assertCanManageTargetUser(
        actorRoles,
        current.roles.map((r) => r.role.code),
      );
      if (current.status === 'removed') {
        throw new ConflictException({
          code: 'USER_ALREADY_REMOVED',
          message: 'Esta conta já foi removida.',
        });
      }

      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: {
          revokedAt: now,
          revocationReason: 'account_removed',
        },
      });

      await tx.invitation.updateMany({
        where: { userId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.userRole.deleteMany({
        where: { userId: id },
      });

      await tx.user.update({
        where: { id },
        data: {
          status: 'removed',
          removedAt: now,
          passwordHash: null,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId,
          action: 'user.removed',
          resourceType: 'user',
          resourceId: id,
          summary: `Conta de "${current.realName}" (${current.email}) removida e acessos revogados.`,
        },
      });
    });

    const updated = await this.loadUserOrThrow(id);
    this.presenceEvents?.emit('user_removed');
    return {
      data: {
        removed: true as const,
        user: serializeUser(updated, now),
      },
    };
  }

  async listAuditEvents(query: Record<string, unknown>) {
    const { page, perPage, q } = parseManagementPagination(query);
    const action =
      typeof query.action === 'string' && query.action.trim()
        ? query.action.trim()
        : undefined;
    const resourceType =
      typeof query.resourceType === 'string' && query.resourceType.trim()
        ? query.resourceType.trim()
        : undefined;

    const events = await this.prisma.auditEvent.findMany({
      where: {
        ...(action ? { action } : {}),
        ...(resourceType ? { resourceType } : {}),
      },
      include: auditEventInclude,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });

    const search = normalizeSearch(q);
    const filtered = search
      ? events.filter((event) => {
          const haystack = normalizeSearch(
            [
              event.action,
              event.resourceType,
              event.resourceId?.toString() ?? '',
              event.summary,
              event.reason ?? '',
              event.actor?.realName ?? '',
              event.actor?.username ?? '',
              event.actor?.email ?? '',
            ].join(' '),
          );
          return haystack.includes(search);
        })
      : events;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const slice = filtered.slice((page - 1) * perPage, page * perPage);

    return {
      data: slice.map(serializeAuditEvent),
      meta: { page, perPage, total, totalPages },
    };
  }
}
