import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { BudgetsService } from './budgets.service';
import { CreateBucketDto, CreatePeriodDto } from './dto/create-period.dto';
import { DistributeIncomeDto } from './dto/distribute-income.dto';
import { UpdateBucketDto, UpdatePeriodDto } from './dto/update-budget.dto';

@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  @Post('periods')
  createPeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePeriodDto,
  ) {
    return this.budgetsService.createPeriod(user.id, dto);
  }

  @Get('periods')
  listPeriods(@CurrentUser() user: AuthenticatedUser) {
    return this.budgetsService.listPeriods(user.id);
  }

  @Get('periods/active')
  getActivePeriod(@CurrentUser() user: AuthenticatedUser) {
    return this.budgetsService.getActivePeriod(user.id);
  }

  @Patch('periods/:periodId')
  updatePeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: UpdatePeriodDto,
  ) {
    return this.budgetsService.updatePeriod(user.id, periodId, dto);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('periods/:periodId')
  async deletePeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('periodId', ParseUUIDPipe) periodId: string,
  ) {
    await this.budgetsService.deletePeriod(user.id, periodId);
  }

  @Post('periods/:periodId/buckets')
  createBucket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: CreateBucketDto,
  ) {
    return this.budgetsService.createBucket(user.id, periodId, dto);
  }

  @Post('periods/:periodId/distribute')
  distributeIncome(
    @CurrentUser() user: AuthenticatedUser,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: DistributeIncomeDto,
  ) {
    return this.budgetsService.distributeIncome(user.id, periodId, dto);
  }

  @Patch('buckets/:bucketId')
  updateBucket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bucketId', ParseUUIDPipe) bucketId: string,
    @Body() dto: UpdateBucketDto,
  ) {
    return this.budgetsService.updateBucket(user.id, bucketId, dto);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('buckets/:bucketId')
  async deleteBucket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bucketId', ParseUUIDPipe) bucketId: string,
  ) {
    await this.budgetsService.deleteBucket(user.id, bucketId);
  }
}
