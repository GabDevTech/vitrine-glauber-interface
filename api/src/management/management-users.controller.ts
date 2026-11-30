import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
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
  constructor(private readonly users: ManagementUsersService) {}

  @Get('users')
  @Roles('admin')
  listUsers() {
    return this.users.list();
  }

  @Post('users')
  @Roles('admin')
  createUser(@Req() request: ManagementRequest, @Body() body: JsonBody = {}) {
    return this.users.create(BigInt(request.managementUser!.id), body);
  }

  @Get('users/:id')
  @Roles('admin')
  getUser(@Param('id') id: string) {
    return this.users.getById(id);
  }

  @Get('users/:id/presence')
  @Roles('admin')
  getUserPresence(@Param('id') id: string) {
    return this.users.getPresence(id);
  }

  @Patch('users/:id/roles')
  @Roles('admin')
  updateRoles(
    @Req() request: ManagementRequest,
    @Param('id') id: string,
    @Body() body: JsonBody = {},
  ) {
    return this.users.updateRoles(BigInt(request.managementUser!.id), id, body);
  }

  @Post('users/:id/block')
  @Roles('admin')
  blockUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.block(BigInt(request.managementUser!.id), id);
  }

  @Post('users/:id/unblock')
  @Roles('admin')
  unblockUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.unblock(BigInt(request.managementUser!.id), id);
  }

  @Post('users/:id/resend-invitation')
  @Roles('admin')
  resendInvitation(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.resendInvitation(BigInt(request.managementUser!.id), id);
  }

  @Post('users/:id/cancel-invitation')
  @Roles('admin')
  cancelInvitation(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.cancelInvitation(BigInt(request.managementUser!.id), id);
  }

  @Post('users/:id/reset-password')
  @Roles('admin')
  resetPassword(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.resetPassword(BigInt(request.managementUser!.id), id);
  }

  @Delete('users/:id')
  @Roles('admin')
  removeUser(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.users.remove(BigInt(request.managementUser!.id), id);
  }

  @Get('audit-events')
  @Roles('admin')
  listAuditEvents(@Query() query: Record<string, unknown>) {
    return this.users.listAuditEvents(query);
  }
}
