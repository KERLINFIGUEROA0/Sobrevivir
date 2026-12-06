import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toCopBigInt, toCopNumber } from '../../common/utils/money';
import { PrismaService } from '../../database/prisma.service';
import type { BudgetBucket, BudgetPeriod } from '../../generated/prisma/client';
import { TransactionType } from '../../generated/prisma/enums';
import { CreateBucketDto, CreatePeriodDto } from './dto/create-period.dto';
import { DistributeIncomeDto } from './dto/distribute-income.dto';
import { UpdateBucketDto, UpdatePeriodDto } from './dto/update-budget.dto';

export interface SerializedBucket {
  id: string;
  periodId: string;
  name: string;
  kind: BudgetBucket['kind'];
  allocatedAmount: number;
  dueDay: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SerializedPeriod {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  baseIncome: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  buckets?: SerializedBucket[];
}

/**
 * Manages monthly/biweekly COP budget periods and salary allocation buckets.
 */
@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  async createPeriod(
    userId: string,
    dto: CreatePeriodDto,
  ): Promise<SerializedPeriod> {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    this.assertValidDateRange(startDate, endDate);

    const isActive = dto.isActive ?? true;
    const carryOverBuckets = dto.carryOverBuckets ?? true;

    const period = await this.prisma.$transaction(async (tx) => {
      const templatePeriod = carryOverBuckets
        ? await tx.budgetPeriod.findFirst({
            where: { userId },
            orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
            include: { buckets: { orderBy: { createdAt: 'asc' } } },
          })
        : null;

      if (isActive) {
        await tx.budgetPeriod.updateMany({
          where: { userId, isActive: true },
          data: { isActive: false },
        });
      }

      const createdPeriod = await tx.budgetPeriod.create({
        data: {
          userId,
          name: dto.name.trim(),
          startDate,
          endDate,
          baseIncome: toCopBigInt(dto.baseIncome),
          isActive,
        },
      });

      if (templatePeriod && templatePeriod.buckets.length > 0) {
        await tx.budgetBucket.createMany({
          data: templatePeriod.buckets.map((bucket) => ({
            userId,
            periodId: createdPeriod.id,
            name: bucket.name,
            kind: bucket.kind,
            allocatedAmount: bucket.allocatedAmount,
            dueDay: bucket.dueDay,
          })),
        });
      }

      return tx.budgetPeriod.findUniqueOrThrow({
        where: { id: createdPeriod.id },
        include: { buckets: { orderBy: { createdAt: 'asc' } } },
      });
    });

    return this.serializePeriod(period);
  }

  async listPeriods(userId: string): Promise<SerializedPeriod[]> {
    const periods = await this.prisma.budgetPeriod.findMany({
      where: { userId },
      orderBy: [{ isActive: 'desc' }, { startDate: 'desc' }],
      include: { buckets: { orderBy: { createdAt: 'asc' } } },
    });
    return periods.map((period) => this.serializePeriod(period));
  }

  async getActivePeriod(userId: string): Promise<SerializedPeriod> {
    const period = await this.prisma.budgetPeriod.findFirst({
      where: { userId, isActive: true },
      include: { buckets: { orderBy: { createdAt: 'asc' } } },
    });

    if (!period) {
      throw new NotFoundException('No active budget period found');
    }

    return this.serializePeriod(period);
  }

  async updatePeriod(
    userId: string,
    periodId: string,
    dto: UpdatePeriodDto,
  ): Promise<SerializedPeriod> {
    const existing = await this.findOwnedPeriodOrFail(userId, periodId);

    const startDate = dto.startDate
      ? new Date(dto.startDate)
      : existing.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    this.assertValidDateRange(startDate, endDate);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isActive === true) {
        await tx.budgetPeriod.updateMany({
          where: { userId, isActive: true, id: { not: periodId } },
          data: { isActive: false },
        });
      }

      return tx.budgetPeriod.update({
        where: { id: periodId },
        data: {
          name: dto.name !== undefined ? dto.name.trim() : undefined,
          startDate: dto.startDate ? startDate : undefined,
          endDate: dto.endDate ? endDate : undefined,
          baseIncome:
            dto.baseIncome !== undefined
              ? toCopBigInt(dto.baseIncome)
              : undefined,
          isActive: dto.isActive,
        },
        include: { buckets: { orderBy: { createdAt: 'asc' } } },
      });
    });

    return this.serializePeriod(updated);
  }

  async deletePeriod(userId: string, periodId: string): Promise<void> {
    await this.findOwnedPeriodOrFail(userId, periodId);
    await this.prisma.budgetPeriod.delete({ where: { id: periodId } });
  }

  async createBucket(
    userId: string,
    periodId: string,
    dto: CreateBucketDto,
  ): Promise<SerializedBucket> {
    await this.findOwnedPeriodOrFail(userId, periodId);
    const name = dto.name.trim();

    const duplicate = await this.prisma.budgetBucket.findUnique({
      where: { periodId_name: { periodId, name } },
    });
    if (duplicate) {
      throw new ConflictException(
        `Bucket "${name}" already exists in this period`,
      );
    }

    const bucket = await this.prisma.budgetBucket.create({
      data: {
        userId,
        periodId,
        name,
        kind: dto.kind,
        allocatedAmount: toCopBigInt(dto.allocatedAmount),
        dueDay: dto.dueDay ?? null,
      },
    });

    return this.serializeBucket(bucket);
  }

  async updateBucket(
    userId: string,
    bucketId: string,
    dto: UpdateBucketDto,
  ): Promise<SerializedBucket> {
    const existing = await this.prisma.budgetBucket.findFirst({
      where: { id: bucketId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Budget bucket not found');
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName && nextName !== existing.name) {
      const duplicate = await this.prisma.budgetBucket.findUnique({
        where: {
          periodId_name: { periodId: existing.periodId, name: nextName },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Bucket "${nextName}" already exists in this period`,
        );
      }
    }

    const updated = await this.prisma.budgetBucket.update({
      where: { id: bucketId },
      data: {
        name: nextName,
        kind: dto.kind,
        allocatedAmount:
          dto.allocatedAmount !== undefined
            ? toCopBigInt(dto.allocatedAmount)
            : undefined,
        dueDay: dto.dueDay !== undefined ? dto.dueDay : undefined,
      },
    });

    return this.serializeBucket(updated);
  }

  async deleteBucket(userId: string, bucketId: string): Promise<void> {
    const existing = await this.prisma.budgetBucket.findFirst({
      where: { id: bucketId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Budget bucket not found');
    }

    await this.prisma.budgetBucket.delete({ where: { id: bucketId } });
  }

  /**
   * Distributes a period's salary/income across buckets using fixed COP amounts or percentages.
   */
  async distributeIncome(
    userId: string,
    periodId: string,
    dto: DistributeIncomeDto,
  ): Promise<SerializedPeriod> {
    const period = await this.findOwnedPeriodOrFail(userId, periodId);

    const extraIncomeAgg = await this.prisma.transaction.aggregate({
      where: { userId, periodId, type: TransactionType.INCOME },
      _sum: { amount: true },
    });
    const extraIncome = toCopNumber(extraIncomeAgg._sum.amount ?? 0n);
    const effectiveBaseIncome =
      dto.baseIncome !== undefined
        ? dto.baseIncome
        : toCopNumber(period.baseIncome);
    const totalIncome = effectiveBaseIncome + extraIncome;

    const seenNames = new Set<string>();
    const resolvedAllocations = dto.allocations.map((item) => {
      const name = item.name.trim();
      const key = name.toLowerCase();
      if (seenNames.has(key)) {
        throw new BadRequestException(
          `Duplicate bucket name "${name}" in distribution`,
        );
      }
      seenNames.add(key);

      const hasAmount = item.allocatedAmount !== undefined;
      const hasPercentage = item.percentage !== undefined;
      if (hasAmount === hasPercentage) {
        throw new BadRequestException(
          `Bucket "${name}" must specify either allocatedAmount or percentage`,
        );
      }

      const allocatedAmount = hasAmount
        ? item.allocatedAmount!
        : Math.round((totalIncome * item.percentage!) / 100);

      return {
        name,
        kind: item.kind,
        allocatedAmount,
        dueDay: item.dueDay ?? null,
      };
    });

    const updatedPeriod = await this.prisma.$transaction(async (tx) => {
      if (dto.baseIncome !== undefined) {
        await tx.budgetPeriod.update({
          where: { id: periodId },
          data: { baseIncome: toCopBigInt(dto.baseIncome) },
        });
      }

      for (const allocation of resolvedAllocations) {
        await tx.budgetBucket.upsert({
          where: {
            periodId_name: {
              periodId,
              name: allocation.name,
            },
          },
          update: {
            kind: allocation.kind,
            allocatedAmount: toCopBigInt(allocation.allocatedAmount),
            dueDay: allocation.dueDay,
          },
          create: {
            userId,
            periodId,
            name: allocation.name,
            kind: allocation.kind,
            allocatedAmount: toCopBigInt(allocation.allocatedAmount),
            dueDay: allocation.dueDay,
          },
        });
      }

      return tx.budgetPeriod.findUniqueOrThrow({
        where: { id: periodId },
        include: { buckets: { orderBy: { createdAt: 'asc' } } },
      });
    });

    return this.serializePeriod(updatedPeriod);
  }

  private async findOwnedPeriodOrFail(userId: string, periodId: string) {
    const period = await this.prisma.budgetPeriod.findFirst({
      where: { id: periodId, userId },
    });
    if (!period) {
      throw new NotFoundException('Budget period not found');
    }
    return period;
  }

  private assertValidDateRange(startDate: Date, endDate: Date): void {
    if (startDate > endDate) {
      throw new BadRequestException('startDate must be on or before endDate');
    }
  }

  private serializeBucket(bucket: BudgetBucket): SerializedBucket {
    return {
      id: bucket.id,
      periodId: bucket.periodId,
      name: bucket.name,
      kind: bucket.kind,
      allocatedAmount: toCopNumber(bucket.allocatedAmount),
      dueDay: bucket.dueDay,
      createdAt: bucket.createdAt,
      updatedAt: bucket.updatedAt,
    };
  }

  private serializePeriod(
    period: BudgetPeriod & { buckets?: BudgetBucket[] },
  ): SerializedPeriod {
    return {
      id: period.id,
      name: period.name,
      startDate: period.startDate,
      endDate: period.endDate,
      baseIncome: toCopNumber(period.baseIncome),
      isActive: period.isActive,
      createdAt: period.createdAt,
      updatedAt: period.updatedAt,
      buckets: period.buckets?.map((bucket) => this.serializeBucket(bucket)),
    };
  }
}
