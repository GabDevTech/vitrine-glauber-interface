import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import argon2 from 'argon2';
import sharp, { type Metadata } from 'sharp';
import type { Prisma, UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { validPassword } from '../auth/auth.security.js';
import {
  MAX_MEDIA_BYTES,
  sanitizeFilename,
  type UploadedFileLike,
} from './management-media.service.js';
import type { ManagedRoleCode } from './management-users.service.js';

const AVATAR_DIMENSION = 512;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const STORAGE_KEY_PATTERN = /^[a-zA-Z0-9_-]{16,128}\.webp$/;
const ROLE_ORDER: Record<ManagedRoleCode, number> = {
  editor: 0,
  moderator: 1,
  coadmin: 2,
  admin: 3,
};

const profileInclude = {
  roles: { include: { role: true } },
} as const;

type ProfileUserRecord = Prisma.UserGetPayload<{
  include: typeof profileInclude;
}>;

export type SerializedProfile = {
  id: string;
  username: string;
  realName: string;
  email: string;
  status: UserStatus;
  roles: ManagedRoleCode[];
  avatarUrl: string | null;
  createdAt: string;
  activatedAt: string | null;
  lastActivityAt: string | null;
};

function serializeProfile(user: ProfileUserRecord): SerializedProfile {
  const roles = user.roles
    .map((entry) => entry.role.code as ManagedRoleCode)
    .filter((code) => code in ROLE_ORDER)
    .sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);

  return {
    id: user.id.toString(),
    username: user.username ?? '',
    realName: user.realName,
    email: user.email,
    status: user.status,
    roles,
    avatarUrl: user.avatarMediaId
      ? `/api/v1/management/media/${user.avatarMediaId.toString()}`
      : null,
    createdAt: user.createdAt.toISOString(),
    activatedAt: user.activatedAt ? user.activatedAt.toISOString() : null,
    lastActivityAt: user.lastActivityAt
      ? user.lastActivityAt.toISOString()
      : null,
  };
}

@Injectable()
export class ManagementMeService {
  private readonly uploadRoot = path.resolve(
    process.cwd(),
    'storage',
    'uploads',
  );

  constructor(private readonly prisma: PrismaService) {}

  private async loadActiveUserOrThrow(
    userId: bigint,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<ProfileUserRecord> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      include: profileInclude,
    });
    if (!user || user.status !== 'active') {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Conta não encontrada.',
      });
    }
    return user;
  }

  async getProfile(userId: bigint): Promise<{ data: SerializedProfile }> {
    const user = await this.loadActiveUserOrThrow(userId);
    return { data: serializeProfile(user) };
  }

  async changePassword(
    userId: bigint,
    body: Record<string, unknown>,
  ): Promise<{ data: { changed: true; sessionsRevoked: true } }> {
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string'
        ? body.confirmPassword
        : undefined;

    if (!currentPassword) {
      throw new UnprocessableEntityException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Informe sua senha atual.',
        details: { currentPassword: ['Informe sua senha atual.'] },
      });
    }

    if (!validPassword(newPassword)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_PASSWORD',
        message: 'A nova senha deve ter entre 8 e 130 caracteres.',
        details: {
          newPassword: ['A nova senha deve ter entre 8 e 130 caracteres.'],
        },
      });
    }

    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      throw new UnprocessableEntityException({
        code: 'PASSWORD_CONFIRMATION_MISMATCH',
        message: 'A confirmação da nova senha não coincide.',
        details: {
          confirmPassword: ['A confirmação da nova senha não coincide.'],
        },
      });
    }

    const user = await this.loadActiveUserOrThrow(userId);
    const matchesCurrent = user.passwordHash
      ? await argon2
          .verify(user.passwordHash, currentPassword)
          .catch(() => false)
      : false;

    if (!matchesCurrent) {
      throw new UnprocessableEntityException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'A senha atual informada está incorreta.',
        details: {
          currentPassword: ['A senha atual informada está incorreta.'],
        },
      });
    }

    if (newPassword === currentPassword) {
      throw new UnprocessableEntityException({
        code: 'SAME_PASSWORD',
        message: 'A nova senha deve ser diferente da senha atual.',
        details: {
          newPassword: ['A nova senha deve ser diferente da senha atual.'],
        },
      });
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
    });
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: {
          revokedAt: now,
          revocationReason: 'password_changed',
        },
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: userId,
          action: 'user.password_changed',
          resourceType: 'user',
          resourceId: userId,
          summary: `Senha alterada pelo próprio usuário "${user.realName}" (${user.email}) e sessões revogadas.`,
        },
      });
    });

    return { data: { changed: true, sessionsRevoked: true } };
  }

  async updateAvatar(
    userId: bigint,
    file: UploadedFileLike | undefined,
  ): Promise<{ data: SerializedProfile }> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_ERROR',
        message: 'Envie um arquivo de imagem válido.',
        details: { file: ['Arquivo obrigatório.'] },
      });
    }
    if (file.buffer.length > MAX_MEDIA_BYTES) {
      throw new UnprocessableEntityException({
        code: 'FILE_TOO_LARGE',
        message: 'A imagem deve ter no máximo 8 MB.',
        details: { file: ['Tamanho máximo permitido: 8 MB.'] },
      });
    }

    let metadata: Metadata;
    try {
      metadata = await sharp(file.buffer).metadata();
    } catch {
      throw new UnprocessableEntityException({
        code: 'INVALID_IMAGE',
        message: 'O arquivo enviado não é uma imagem válida.',
      });
    }

    if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
      throw new UnprocessableEntityException({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Formatos aceitos: JPG, PNG ou WebP.',
      });
    }

    const processed = await sharp(file.buffer)
      .rotate()
      .resize({
        width: AVATAR_DIMENSION,
        height: AVATAR_DIMENSION,
        fit: 'cover',
        position: 'centre',
      })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });

    const storageKey = `${randomBytes(24).toString('base64url')}.webp`;
    await mkdir(this.uploadRoot, { recursive: true });
    await writeFile(path.join(this.uploadRoot, storageKey), processed.data);

    let previousStorageKey: string | null = null;
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const current = await this.loadActiveUserOrThrow(userId, tx);
        const createdMedia = await tx.media.create({
          data: {
            storageKey,
            originalFilename: sanitizeFilename(file.originalname),
            mimeType: 'image/webp',
            sizeBytes: processed.info.size,
            width: processed.info.width,
            height: processed.info.height,
            kind: 'user_avatar',
            status: 'linked',
            createdByUserId: userId,
          },
        });

        const updatedUser = await tx.user.update({
          where: { id: userId },
          data: { avatarMediaId: createdMedia.id },
          include: profileInclude,
        });

        if (current.avatarMediaId) {
          previousStorageKey = await this.markOrphanAvatarRemoved(
            tx,
            current.avatarMediaId,
            userId,
          );
        }

        await tx.auditEvent.create({
          data: {
            actorUserId: userId,
            action: 'user.avatar_updated',
            resourceType: 'user',
            resourceId: userId,
            summary: `Foto de perfil atualizada por "${current.realName}" (${current.email}).`,
          },
        });

        return updatedUser;
      });

      if (previousStorageKey && STORAGE_KEY_PATTERN.test(previousStorageKey)) {
        await unlink(path.join(this.uploadRoot, previousStorageKey)).catch(
          () => {},
        );
      }

      return { data: serializeProfile(updated) };
    } catch (error) {
      await unlink(path.join(this.uploadRoot, storageKey)).catch(() => {});
      throw error;
    }
  }

  async removeAvatar(userId: bigint): Promise<{ data: SerializedProfile }> {
    let previousStorageKey: string | null = null;
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await this.loadActiveUserOrThrow(userId, tx);
      if (!current.avatarMediaId) {
        return current;
      }

      const previousId = current.avatarMediaId;
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { avatarMediaId: null },
        include: profileInclude,
      });

      previousStorageKey = await this.markOrphanAvatarRemoved(
        tx,
        previousId,
        userId,
      );

      await tx.auditEvent.create({
        data: {
          actorUserId: userId,
          action: 'user.avatar_removed',
          resourceType: 'user',
          resourceId: userId,
          summary: `Foto de perfil removida por "${current.realName}" (${current.email}).`,
        },
      });

      return updatedUser;
    });

    if (previousStorageKey && STORAGE_KEY_PATTERN.test(previousStorageKey)) {
      await unlink(path.join(this.uploadRoot, previousStorageKey)).catch(
        () => {},
      );
    }

    return { data: serializeProfile(updated) };
  }

  private async markOrphanAvatarRemoved(
    tx: Prisma.TransactionClient,
    mediaId: bigint,
    actorUserId: bigint,
  ): Promise<string | null> {
    const media = await tx.media.findUnique({
      where: { id: mediaId },
      include: {
        _count: {
          select: {
            boxCoverRevisions: true,
            boxPortraitRevisions: true,
            productRevisions: true,
            avatarUsers: true,
          },
        },
      },
    });
    if (!media || media.status === 'removed') return null;

    const remainingLinks =
      media._count.boxCoverRevisions +
      media._count.boxPortraitRevisions +
      media._count.productRevisions +
      media._count.avatarUsers;

    if (remainingLinks > 0) return null;

    await tx.media.update({
      where: { id: mediaId },
      data: {
        status: 'removed',
        deletedByUserId: actorUserId,
        deletedAt: new Date(),
      },
    });
    return media.storageKey;
  }
}
