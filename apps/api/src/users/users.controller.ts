import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { Profile } from '../common/types.js';

@Controller('users')
@UseGuards(AuthGuard)
export class UsersController {
  @Get('me')
  me(@CurrentUser() profile: Profile) {
    return profile;
  }
}
