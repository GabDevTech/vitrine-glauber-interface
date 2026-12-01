import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import type { PrismaService } from '../database/prisma.service.js';
import type { FieldErrors } from './editorial-validation.js';
import {
  ManagementUsersService,
  assertCanManageTargetUser,
  assertRoleAssignmentAllowed,
  buildInvitationUrl,
  buildPasswordResetUrl,
  computeUserPresence,
  normalizeInviteEmail,
  normalizeInviteRealName,
  parseRolesList,
} from './management-users.service.js';

describe('management-users pure helpers', () => {
  describe('normalizeInviteEmail & normalizeInviteRealName', () => {
    it('normaliza e valida e-mail e nome real válidos', () => {
      const errors: FieldErrors = {};
      expect(normalizeInviteEmail('  Gestora@Vitrine.org.br ', errors)).toBe(
        'gestora@vitrine.org.br',
      );
      expect(normalizeInviteRealName('  Maria   da   Serra ', errors)).toBe(
        'Maria da Serra',
      );
      expect(errors).toEqual({});
    });

    it('rejeita e-mails e nomes inválidos com erro de campo', () => {
      const errors: FieldErrors = {};
      expect(normalizeInviteEmail('invalido-sem-dominio', errors)).toBe('');
      expect(normalizeInviteRealName('A', errors)).toBe('');
      expect(errors.email).toBeDefined();
      expect(errors.realName).toBeDefined();
    });
  });

  describe('parseRolesList', () => {
    it('aceita exatamente um papel válido (incluindo coadmin) e deduplica repetições do mesmo papel', () => {
      const singleErrors: FieldErrors = {};
      expect(parseRolesList(['coadmin'], singleErrors)).toEqual(['coadmin']);
      expect(singleErrors).toEqual({});

      const dupErrors: FieldErrors = {};
      expect(parseRolesList(['editor', 'editor'], dupErrors)).toEqual(['editor']);
      expect(dupErrors).toEqual({});
    });

    it('rejeita múltiplos papéis distintos na mesma conta', () => {
      const errors: FieldErrors = {};
      expect(parseRolesList(['admin', 'editor'], errors)).toEqual([]);
      expect(errors.roles).toBeDefined();
    });

    it('rejeita lista vazia ou papel desconhecido', () => {
      const emptyErrors: FieldErrors = {};
      expect(parseRolesList([], emptyErrors)).toEqual([]);
      expect(emptyErrors.roles).toBeDefined();

      const invalidErrors: FieldErrors = {};
      expect(parseRolesList(['superadmin'], invalidErrors)).toEqual([]);
      expect(invalidErrors.roles).toBeDefined();
    });
  });

  describe('hierarquia de papéis (editor < moderator < coadmin < admin único)', () => {
    it('proíbe atribuir papel admin para qualquer ator (ADMIN_ROLE_RESTRICTED)', () => {
      for (const actorRoles of [['admin'], ['coadmin']]) {
        try {
          assertRoleAssignmentAllowed(actorRoles, ['admin']);
          expect(true).toBe(false);
        } catch (err) {
          expect(err).toBeInstanceOf(ForbiddenException);
          expect((err as ForbiddenException).getResponse()).toMatchObject({
            code: 'ADMIN_ROLE_RESTRICTED',
          });
        }
      }
    });

    it('permite admin nomear coadmin, moderator e editor; bloqueia coadmin nomear coadmin', () => {
      expect(() => assertRoleAssignmentAllowed(['admin'], ['coadmin'])).not.toThrow();
      expect(() => assertRoleAssignmentAllowed(['admin'], ['moderator'])).not.toThrow();
      expect(() => assertRoleAssignmentAllowed(['admin'], ['editor'])).not.toThrow();

      expect(() => assertRoleAssignmentAllowed(['coadmin'], ['editor'])).not.toThrow();
      expect(() =>
        assertRoleAssignmentAllowed(['coadmin'], ['moderator']),
      ).not.toThrow();

      try {
        assertRoleAssignmentAllowed(['coadmin'], ['coadmin']);
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toMatchObject({
          code: 'INSUFFICIENT_ROLE_HIERARCHY',
        });
      }
    });

    it('impede coadmin de gerenciar contas coadmin ou admin, permitindo editor e moderator', () => {
      expect(() => assertCanManageTargetUser(['coadmin'], ['editor'])).not.toThrow();
      expect(() => assertCanManageTargetUser(['coadmin'], ['moderator'])).not.toThrow();
      expect(() => assertCanManageTargetUser(['admin'], ['coadmin'])).not.toThrow();

      for (const targetRoles of [['coadmin'], ['admin']]) {
        try {
          assertCanManageTargetUser(['coadmin'], targetRoles);
          expect(true).toBe(false);
        } catch (err) {
          expect(err).toBeInstanceOf(ForbiddenException);
          expect((err as ForbiddenException).getResponse()).toMatchObject({
            code: 'INSUFFICIENT_ROLE_HIERARCHY',
          });
        }
      }
    });
  });

  describe('ManagementUsersService.create & updateRoles', () => {
    it('impede alteração ou remoção do papel da própria conta com CANNOT_MODIFY_SELF', async () => {
      const service = new ManagementUsersService({} as PrismaService);

      await expect(
        service.updateRoles(1n, ['admin'], '1', { roles: ['coadmin'] }),
      ).rejects.toThrow(ConflictException);

      try {
        await service.updateRoles(1n, ['admin'], '1', { roles: ['editor'] });
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'CANNOT_MODIFY_SELF',
        });
      }
    });

    it('impede criar conta admin ou coadmin promover para coadmin via serviço', async () => {
      const service = new ManagementUsersService({} as PrismaService);

      await expect(
        service.create(1n, ['admin'], {
          realName: 'Novo Admin',
          email: 'novo@vitrine.org.br',
          roles: ['admin'],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateRoles(2n, ['coadmin'], '3', { roles: ['coadmin'] }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('computeUserPresence', () => {
    const now = new Date('2026-11-30T12:00:00.000Z');

    it('retorna online quando há sessão válida com atividade nos últimos 5 minutos', () => {
      const recent = new Date('2026-11-30T11:57:00.000Z');
      const presence = computeUserPresence(
        [
          {
            revokedAt: null,
            lastActivityAt: recent,
            idleExpiresAt: new Date('2026-11-30T12:27:00.000Z'),
            absoluteExpiresAt: new Date('2026-11-30T23:00:00.000Z'),
          },
        ],
        recent,
        now,
      );
      expect(presence).toEqual({
        status: 'online',
        label: 'Online agora',
        lastActivityAt: recent.toISOString(),
      });
    });

    it('retorna idle quando há sessão válida (até 30 min) mas sem atividade nos últimos 5 minutos', () => {
      const tenMinutesAgo = new Date('2026-11-30T11:50:00.000Z');
      const presence = computeUserPresence(
        [
          {
            revokedAt: null,
            lastActivityAt: tenMinutesAgo,
            idleExpiresAt: new Date('2026-11-30T12:20:00.000Z'),
            absoluteExpiresAt: new Date('2026-11-30T23:00:00.000Z'),
          },
        ],
        tenMinutesAgo,
        now,
      );
      expect(presence).toEqual({
        status: 'idle',
        label: 'Ausente',
        lastActivityAt: tenMinutesAgo.toISOString(),
      });
    });

    it('retorna offline quando não há sessões ativas válidas', () => {
      const oldActivity = new Date('2026-11-30T10:00:00.000Z');
      const presence = computeUserPresence(
        [
          {
            revokedAt: null,
            lastActivityAt: oldActivity,
            idleExpiresAt: new Date('2026-11-30T10:30:00.000Z'),
            absoluteExpiresAt: new Date('2026-11-30T22:00:00.000Z'),
          },
        ],
        oldActivity,
        now,
      );
      expect(presence).toEqual({
        status: 'offline',
        label: 'Offline',
        lastActivityAt: oldActivity.toISOString(),
      });
    });
  });

  describe('buildInvitationUrl', () => {
    it('monta URL de convite com token no fragmento (#token=...)', () => {
      const url = buildInvitationUrl('tok_abc123');
      expect(url).toContain('/gestao/convite/aceitar#token=tok_abc123');
    });
  });

  describe('buildPasswordResetUrl', () => {
    it('monta URL de redefinição de senha com token no fragmento (#token=...)', () => {
      const url = buildPasswordResetUrl('tok_reset123');
      expect(url).toContain('/gestao/senha/redefinir#token=tok_reset123');
    });
  });
});
