import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PresenceEventsService } from './presence-events.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, PresenceEventsService],
  exports: [AuthService, PresenceEventsService],
})
export class AuthModule {}
