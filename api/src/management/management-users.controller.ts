import {
  Body,
  Controller,
  Delete,
  Get,
  type MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { PresenceEventsService } from '../auth/presence-events.service.js';
import {
  ManagementAccessGuard,
  type ManagementRequest,
} from './management-access.guard.js';
import { Roles } from './roles.decorator.js';
import { ManagementUsersService } from './management-users.service.js';
import type { JsonBody } from './editorial-validation.js';

@Controller('management')
@UseGuards(ManagementAccessGuard)
export class ManagementUsersController {
  constructor(
    private readonly users: ManagementUsersService,
    private readonly presenceEvents: PresenceEventsService,
  ) {}

  @Get('users')
  @Roles('coadmin', 'admin')
  listUsers() {
    return this.users.list();
  }

  @Post('users')
  @Roles('coadmin', 'admin')
  createUser(@Req() request: ManagementRequest, @Body() body: JsonBody = {}) {
    return this.users.create(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      body,
    );
  }

  @Sse('users/events')
  @Roles('coadmin', 'admin')
  streamUserEvents(): Observable<MessageEvent> {
    return this.presenceEvents.stream();
  }

  @Get('users/:id')
  @Roles('coadmin', 'admin')
  getUser(@Param('id') id: string) {
    return this.users.getById(id);
  }

  @Get('users/:id/presence')
  @Roles('coadmin', 'admin')
  getUserPresence(@Param('id') id: string) {
    return this.users.getPresence(id);
  }

  @Patch('users/:id/roles')
  @Roles('coadmin', 'admin')
  updateRoles(
    @Req() request: ManagementRequest,
    @Param('id') id: string,
    @Body() body: JsonBody = {},
  ) {
    return this.users.updateRoles(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
      body,
    );
  }

  @Post('users/:id/block')
  @Roles('coadmin', 'admin')
  blockUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.block(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Post('users/:id/unblock')
  @Roles('coadmin', 'admin')
  unblockUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.unblock(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Post('users/:id/resend-invitation')
  @Roles('coadmin', 'admin')
  resendInvitation(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.resendInvitation(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Post('users/:id/cancel-invitation')
  @Roles('coadmin', 'admin')
  cancelInvitation(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.cancelInvitation(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Post('users/:id/reset-password')
  @Roles('coadmin', 'admin')
  resetPassword(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.resetPassword(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Delete('users/:id')
  @Roles('coadmin', 'admin')
  removeUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.remove(
      BigInt(request.managementUser!.id),
      request.managementUser!.roles,
      id,
    );
  }

  @Get('audit-events')
  @Roles('coadmin', 'admin')
  listAuditEvents(@Query() query: Record<string, unknown>) {
    return this.users.listAuditEvents(query);
  }
}
