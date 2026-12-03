import { UnprocessableEntityException } from '@nestjs/common';
import argon2 from 'argon2';
import { ManagementMeService } from './management-me.service.js';
import type { PrismaService } from '../database/prisma.service.js';

describe('ManagementMeService', () => {
  const baseUser = {
    id: 7n,
    username: 'Gui2',
    realName: 'Gabriel Ribeiro',
    email: 'gabriel@example.com',
    passwordHash: '',
    avatarMediaId: 42n,
    status: 'active' as const,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    activatedAt: new Date('2026-11-01T11:00:00.000Z'),
    lastActivityAt: new Date('2026-11-30T20:00:00.000Z'),
    roles: [{ role: { code: 'admin' } }],
  };

  it('retorna o perfil sem expor passwordHash e com avatarUrl formatado', async () => {
    const prisma = {
      user: {
        findUnique: async () => ({
          ...baseUser,
          passwordHash: '$argon2id$segredo',
        }),
      },
    } as unknown as PrismaService;

    const service = new ManagementMeService(prisma);
    const result = await service.getProfile(7n);

    expect(result.data).toEqual({
      id: '7',
      username: 'Gui2',
      realName: 'Gabriel Ribeiro',
      email: 'gabriel@example.com',
      status: 'active',
      roles: ['admin'],
      avatarUrl: '/api/v1/management/media/42',
      createdAt: '2026-11-01T10:00:00.000Z',
      activatedAt: '2026-11-01T11:00:00.000Z',
      lastActivityAt: '2026-11-30T20:00:00.000Z',
    });
    expect('passwordHash' in result.data).toBe(false);
  });

  it('rejeita troca de senha quando a senha atual está incorreta', async () => {
    const hash = await argon2.hash('SenhaAtual123!', { type: argon2.argon2id });
    const prisma = {
      user: {
        findUnique: async () => ({ ...baseUser, passwordHash: hash }),
      },
    } as unknown as PrismaService;

    const service = new ManagementMeService(prisma);
    await expect(
      service.changePassword(7n, {
        currentPassword: 'SenhaErrada123!',
        newPassword: 'NovaSenha123!',
        confirmPassword: 'NovaSenha123!',
      }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('atualiza senha, revoga todas as sessões e registra auditoria', async () => {
    const hash = await argon2.hash('SenhaAtual123!', { type: argon2.argon2id });
    let updatedPasswordHash = '';
    let revokedSessions = false;
    let auditedAction = '';

    const tx = {
      user: {
        update: async (args: { data: { passwordHash: string } }) => {
          updatedPasswordHash = args.data.passwordHash;
          return baseUser;
        },
      },
      session: {
        updateMany: async (args: {
          where: { userId: bigint; revokedAt: null };
          data: { revocationReason: string };
        }) => {
          expect(args.where.userId).toBe(7n);
          expect(args.data.revocationReason).toBe('password_changed');
          revokedSessions = true;
          return { count: 2 };
        },
      },
      auditEvent: {
        create: async (args: { data: { action: string } }) => {
          auditedAction = args.data.action;
          return { id: 1n };
        },
      },
    };

    const prisma = {
      user: {
        findUnique: async () => ({ ...baseUser, passwordHash: hash }),
      },
      $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
    } as unknown as PrismaService;

    const service = new ManagementMeService(prisma);
    const result = await service.changePassword(7n, {
      currentPassword: 'SenhaAtual123!',
      newPassword: 'NovaSenhaForte456!',
      confirmPassword: 'NovaSenhaForte456!',
    });

    expect(result).toEqual({ data: { changed: true, sessionsRevoked: true } });
    expect(revokedSessions).toBe(true);
    expect(auditedAction).toBe('user.password_changed');
    expect(await argon2.verify(updatedPasswordHash, 'NovaSenhaForte456!')).toBe(
      true,
    );
  });
});
