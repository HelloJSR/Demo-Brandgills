import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { AdminService } from './admin.service.js';
import type { AccountStatus, Profile } from '../common/types.js';

@Controller('admin/users')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get()
  list(@Query('status') status?: AccountStatus) {
    return this.adminService.listUsers(status);
  }

  @Post(':id/approve')
  approve(@Param('id') id: string, @CurrentUser() admin: Profile, @Body('notes') notes?: string) {
    return this.adminService.applyTransition(id, 'approve', admin.id, notes);
  }

  @Post(':id/reject')
  reject(@Param('id') id: string, @CurrentUser() admin: Profile, @Body('notes') notes?: string) {
    return this.adminService.applyTransition(id, 'reject', admin.id, notes);
  }

  @Post(':id/suspend')
  suspend(@Param('id') id: string, @CurrentUser() admin: Profile, @Body('notes') notes?: string) {
    return this.adminService.applyTransition(id, 'suspend', admin.id, notes);
  }

  @Post(':id/reactivate')
  reactivate(@Param('id') id: string, @CurrentUser() admin: Profile, @Body('notes') notes?: string) {
    return this.adminService.applyTransition(id, 'reactivate', admin.id, notes);
  }

  @Post(':id/deactivate')
  deactivate(@Param('id') id: string, @CurrentUser() admin: Profile, @Body('notes') notes?: string) {
    return this.adminService.applyTransition(id, 'deactivate', admin.id, notes);
  }
}
