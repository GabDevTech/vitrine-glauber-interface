import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ManagementAccessGuard,
  type ManagementRequest,
} from './management-access.guard.js';
import { Roles } from './roles.decorator.js';
import { ManagementCategoriesService } from './management-categories.service.js';
import type { JsonBody } from './editorial-validation.js';

@Controller('management/categories')
@UseGuards(ManagementAccessGuard)
export class ManagementCategoriesController {
  constructor(private readonly categories: ManagementCategoriesService) {}

  @Get()
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  list() {
    return this.categories.list();
  }

  @Post()
  @Roles('coadmin', 'admin')
  create(@Req() request: ManagementRequest, @Body() body: JsonBody = {}) {
    return this.categories.create(BigInt(request.managementUser!.id), body);
  }

  @Patch(':id')
  @Roles('coadmin', 'admin')
  update(
    @Req() request: ManagementRequest,
    @Param('id') id: string,
    @Body() body: JsonBody = {},
  ) {
    return this.categories.update(BigInt(request.managementUser!.id), id, body);
  }

  @Post(':id/deactivate')
  @Roles('coadmin', 'admin')
  deactivate(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.categories.deactivate(BigInt(request.managementUser!.id), id);
  }

  @Post(':id/activate')
  @Roles('coadmin', 'admin')
  activate(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.categories.activate(BigInt(request.managementUser!.id), id);
  }

  @Delete(':id')
  @Roles('coadmin', 'admin')
  remove(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.categories.remove(BigInt(request.managementUser!.id), id);
  }
}
