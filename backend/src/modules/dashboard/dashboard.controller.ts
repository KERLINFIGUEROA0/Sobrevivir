import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('periodId', new ParseUUIDPipe({ optional: true }))
    periodId?: string,
  ) {
    return this.dashboardService.getSummary(user.id, periodId);
  }
}
