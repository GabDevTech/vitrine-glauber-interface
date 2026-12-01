import {
  Body,
  Controller,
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
import { ManagementProductsService } from './management-products.service.js';
import type { JsonBody } from './editorial-validation.js';

@Controller('management/products')
@UseGuards(ManagementAccessGuard)
export class ManagementProductsController {
  constructor(private readonly products: ManagementProductsService) {}

  @Get()
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  list(@Query() query: Record<string, unknown>) {
    return this.products.list(query);
  }

  @Post()
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  create(@Req() request: ManagementRequest, @Body() body: JsonBody = {}) {
    return this.products.create(BigInt(request.managementUser!.id), body);
  }

  @Get(':id')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  getById(@Param('id') id: string) {
    return this.products.getById(id);
  }

  @Patch(':id/revision')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  updateRevision(
    @Req() request: ManagementRequest,
    @Param('id') id: string,
    @Body() body: JsonBody = {},
  ) {
    return this.products.updateRevision(
      BigInt(request.managementUser!.id),
      id,
      body,
    );
  }

  @Post(':id/submit-review')
  @Roles('editor', 'moderator', 'coadmin', 'admin')
  submitReview(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.products.submitReview(BigInt(request.managementUser!.id), id);
  }

  @Post(':id/approve')
  @Roles('moderator', 'coadmin', 'admin')
  approve(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.products.approve(BigInt(request.managementUser!.id), id);
  }

  @Post(':id/return')
  @Roles('moderator', 'coadmin', 'admin')
  returnRevision(
    @Req() request: ManagementRequest,
    @Param('id') id: string,
    @Body() body: JsonBody = {},
  ) {
    return this.products.returnRevision(
      BigInt(request.managementUser!.id),
      id,
      body,
    );
  }

  @Post(':id/publish')
  @Roles('moderator', 'coadmin', 'admin')
  publish(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.products.publish(BigInt(request.managementUser!.id), id);
  }

  @Post(':id/deactivate')
  @Roles('moderator', 'coadmin', 'admin')
  deactivate(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.products.deactivate(BigInt(request.managementUser!.id), id);
  }

  @Post(':id/reactivate')
  @Roles('moderator', 'coadmin', 'admin')
  reactivate(@Req() request: ManagementRequest, @Param('id') id: string) {
    return this.products.reactivate(BigInt(request.managementUser!.id), id);
  }
}
