import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ManagementAccessGuard } from './management-access.guard.js';
import { ManagementBoxesController } from './management-boxes.controller.js';
import { ManagementBoxesService } from './management-boxes.service.js';
import { ManagementCategoriesController } from './management-categories.controller.js';
import { ManagementCategoriesService } from './management-categories.service.js';
import { ManagementMediaController } from './management-media.controller.js';
import { ManagementMediaService } from './management-media.service.js';
import { ManagementMeController } from './management-me.controller.js';
import { ManagementMeService } from './management-me.service.js';
import { ManagementProductsController } from './management-products.controller.js';
import { ManagementProductsService } from './management-products.service.js';
import { ManagementUsersController } from './management-users.controller.js';
import { ManagementUsersService } from './management-users.service.js';

@Module({
  imports: [AuthModule],
  controllers: [
    ManagementBoxesController,
    ManagementProductsController,
    ManagementCategoriesController,
    ManagementMediaController,
    ManagementMeController,
    ManagementUsersController,
  ],
  providers: [
    ManagementAccessGuard,
    ManagementBoxesService,
    ManagementProductsService,
    ManagementCategoriesService,
    ManagementMediaService,
    ManagementMeService,
    ManagementUsersService,
  ],
})
export class ManagementModule {}
