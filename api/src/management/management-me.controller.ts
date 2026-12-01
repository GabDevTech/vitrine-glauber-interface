import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { SESSION_COOKIE } from '../auth/auth.security.js';
import {
  ManagementAccessGuard,
  type ManagementRequest,
} from './management-access.guard.js';
import { Roles } from './roles.decorator.js';
import {
  MAX_MEDIA_BYTES,
  type UploadedFileLike,
} from './management-media.service.js';
import { ManagementMeService } from './management-me.service.js';

@Controller('management/me')
@UseGuards(ManagementAccessGuard)
export class ManagementMeController {
  constructor(private readonly me: ManagementMeService) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/api/v1',
    };
  }

  @Get()
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  getProfile(@Req() request: ManagementRequest) {
    return this.me.getProfile(BigInt(request.managementUser!.id));
  }

  @Post('change-password')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  async changePassword(
    @Req() request: ManagementRequest,
    @Body() body: Record<string, unknown> = {},
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.me.changePassword(
      BigInt(request.managementUser!.id),
      body,
    );
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
    return result;
  }

  @Post('avatar')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MEDIA_BYTES },
    }),
  )
  updateAvatar(
    @Req() request: ManagementRequest,
    @UploadedFile() file: UploadedFileLike | undefined,
  ) {
    return this.me.updateAvatar(BigInt(request.managementUser!.id), file);
  }

  @Delete('avatar')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  removeAvatar(@Req() request: ManagementRequest) {
    return this.me.removeAvatar(BigInt(request.managementUser!.id));
  }
}
