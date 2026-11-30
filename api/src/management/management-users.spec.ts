import { describe, expect, it } from '@jest/globals';
import type { FieldErrors } from './editorial-validation.js';
import {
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
    it('aceita papéis cumulativos válidos e ordena de forma estável', () => {
      const errors: FieldErrors = {};
      expect(parseRolesList(['admin', 'editor', 'moderator', 'editor'], errors)).toEqual([
        'editor',
        'moderator',
        'admin',
      ]);
      expect(errors).toEqual({});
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
