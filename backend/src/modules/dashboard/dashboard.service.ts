import { Injectable, NotFoundException } from '@nestjs/common';
import { toCopNumber } from '../../common/utils/money';
import { PrismaService } from '../../database/prisma.service';
import { BucketKind, TransactionType } from '../../generated/prisma/enums';

export interface BucketSummary {
  id: string;
  name: string;
  kind: BucketKind;
  dueDay: number | null;
  allocatedAmount: number;
  spentAmount: number;
  overflowDeducted: number;
  overspentAmount: number;
  remainingAmount: number;
  isOverBudget: boolean;
  progressPercent: number;
}

export interface KindSummary {
  allocated: number;
  spent: number;
  remaining: number;
}

export interface DashboardSummary {
  period: {
    id: string;
    name: string;
    startDate: Date;
    endDate: Date;
    baseIncome: number;
    isActive: boolean;
  };
  totals: {
    baseIncome: number;
    extraIncome: number;
    totalIncome: number;
    totalAllocated: number;
    unallocatedIncome: number;
    isOverAllocated: boolean;
    totalSpent: number;
    cashRemaining: number;
  };
  guidance: {
    mustPayPending: number;
    essentialsRemaining: number;
    savingsProtected: number;
    savingsDeductedByOverspend: number;
    cumulativeSavings: number;
    doNotTouchTotal: number;
    safeToSpend: number;
    canSpendNow: number;
    deficit: number;
  };
  byKind: Record<BucketKind, KindSummary>;
  buckets: BucketSummary[];
}

interface BucketInput {
  id: string;
  periodId: string;
  name: string;
  kind: BucketKind;
  dueDay: number | null;
  allocatedAmount: bigint;
}

function summarizePeriodBuckets(
  periodBuckets: BucketInput[],
  spentByBucketId: Map<string, number>,
) {
  let totalAllocated = 0;
  let nonSavingsOverspend = 0;
  let totalRawSavingsRemaining = 0;

  const baseEntries = periodBuckets.map((bucket) => {
    const allocatedAmount = toCopNumber(bucket.allocatedAmount);
    const spentAmount = spentByBucketId.get(bucket.id) ?? 0;
    const rawRemaining = allocatedAmount - spentAmount;
    const overspentAmount = Math.max(0, -rawRemaining);
    const positiveRemaining = Math.max(0, rawRemaining);

    totalAllocated += allocatedAmount;
    if (bucket.kind === BucketKind.SAVINGS) {
      totalRawSavingsRemaining += positiveRemaining;
    } else {
      nonSavingsOverspend += overspentAmount;
    }

    return {
      bucket,
      allocatedAmount,
      spentAmount,
      overspentAmount,
      positiveRemaining,
    };
  });

  const savingsDeductedByOverspend = Math.min(
    totalRawSavingsRemaining,
    nonSavingsOverspend,
  );

  let remainingToDeduct = savingsDeductedByOverspend;
  const summaries: BucketSummary[] = baseEntries.map((entry) => {
    const { bucket, allocatedAmount, spentAmount, overspentAmount } = entry;
    let overflowDeducted = 0;
    let remainingAmount = entry.positiveRemaining;

    if (bucket.kind === BucketKind.SAVINGS && remainingToDeduct > 0) {
      overflowDeducted = Math.min(entry.positiveRemaining, remainingToDeduct);
      remainingToDeduct -= overflowDeducted;
      remainingAmount = entry.positiveRemaining - overflowDeducted;
    }

    const effectiveUsed = spentAmount + overflowDeducted;
    const progressPercent =
      allocatedAmount > 0
        ? Math.round((effectiveUsed / allocatedAmount) * 100)
        : effectiveUsed > 0
          ? 100
          : 0;

    return {
      id: bucket.id,
      name: bucket.name,
      kind: bucket.kind,
      dueDay: bucket.dueDay,
      allocatedAmount,
      spentAmount,
      overflowDeducted,
      overspentAmount,
      remainingAmount,
      isOverBudget: overspentAmount > 0,
      progressPercent,
    };
  });

  return {
    totalAllocated,
    savingsDeductedByOverspend,
    savingsProtected: totalRawSavingsRemaining - savingsDeductedByOverspend,
    summaries,
  };
}

/**
 * Computes real-time COP budget health: pending obligations, savings with overspend absorption, and safe-to-spend cash.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    userId: string,
    periodId?: string,
  ): Promise<DashboardSummary> {
    const period = await this.prisma.budgetPeriod.findFirst({
      where: periodId ? { id: periodId, userId } : { userId, isActive: true },
      include: {
        buckets: { orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }] },
      },
    });

    if (!period) {
      throw new NotFoundException('Budget period not found');
    }

    const [incomeAgg, expenseSumsByBucket, totalExpenseAgg, allUserBuckets] =
      await Promise.all([
        this.prisma.transaction.aggregate({
          where: { userId, periodId: period.id, type: TransactionType.INCOME },
          _sum: { amount: true },
        }),
        this.prisma.transaction.groupBy({
          by: ['bucketId'],
          where: {
            userId,
            type: TransactionType.EXPENSE,
            bucketId: { not: null },
          },
          _sum: { amount: true },
        }),
        this.prisma.transaction.aggregate({
          where: {
            userId,
            periodId: period.id,
            type: TransactionType.EXPENSE,
          },
          _sum: { amount: true },
        }),
        this.prisma.budgetBucket.findMany({
          where: { userId },
          select: {
            id: true,
            periodId: true,
            name: true,
            kind: true,
            dueDay: true,
            allocatedAmount: true,
          },
        }),
      ]);

    const spentByBucketId = new Map<string, number>();
    for (const row of expenseSumsByBucket) {
      if (row.bucketId) {
        spentByBucketId.set(row.bucketId, toCopNumber(row._sum.amount ?? 0n));
      }
    }

    const periodResult = summarizePeriodBuckets(
      period.buckets,
      spentByBucketId,
    );

    const byKind: Record<BucketKind, KindSummary> = {
      [BucketKind.OBLIGATION]: { allocated: 0, spent: 0, remaining: 0 },
      [BucketKind.ESSENTIAL]: { allocated: 0, spent: 0, remaining: 0 },
      [BucketKind.SAVINGS]: { allocated: 0, spent: 0, remaining: 0 },
      [BucketKind.DISCRETIONARY]: { allocated: 0, spent: 0, remaining: 0 },
    };

    let mustPayPending = 0;
    let essentialsRemaining = 0;

    for (const bucket of periodResult.summaries) {
      byKind[bucket.kind].allocated += bucket.allocatedAmount;
      byKind[bucket.kind].spent += bucket.spentAmount + bucket.overflowDeducted;
      byKind[bucket.kind].remaining += bucket.remainingAmount;

      if (bucket.kind === BucketKind.OBLIGATION) {
        mustPayPending += bucket.remainingAmount;
      } else if (bucket.kind === BucketKind.ESSENTIAL) {
        essentialsRemaining += bucket.remainingAmount;
      }
    }

    const bucketsByPeriod = new Map<string, BucketInput[]>();
    for (const bucket of allUserBuckets) {
      const list = bucketsByPeriod.get(bucket.periodId) ?? [];
      list.push(bucket);
      bucketsByPeriod.set(bucket.periodId, list);
    }

    let cumulativeSavings = 0;
    for (const group of bucketsByPeriod.values()) {
      cumulativeSavings += summarizePeriodBuckets(
        group,
        spentByBucketId,
      ).savingsProtected;
    }

    const baseIncome = toCopNumber(period.baseIncome);
    const extraIncome = toCopNumber(incomeAgg._sum.amount ?? 0n);
    const totalIncome = baseIncome + extraIncome;
    const totalSpent = toCopNumber(totalExpenseAgg._sum.amount ?? 0n);
    const unallocatedIncome = totalIncome - periodResult.totalAllocated;
    const cashRemaining = totalIncome - totalSpent;

    const doNotTouchTotal =
      mustPayPending + essentialsRemaining + periodResult.savingsProtected;
    const safeToSpend = cashRemaining - doNotTouchTotal;

    return {
      period: {
        id: period.id,
        name: period.name,
        startDate: period.startDate,
        endDate: period.endDate,
        baseIncome,
        isActive: period.isActive,
      },
      totals: {
        baseIncome,
        extraIncome,
        totalIncome,
        totalAllocated: periodResult.totalAllocated,
        unallocatedIncome,
        isOverAllocated: unallocatedIncome < 0,
        totalSpent,
        cashRemaining,
      },
      guidance: {
        mustPayPending,
        essentialsRemaining,
        savingsProtected: periodResult.savingsProtected,
        savingsDeductedByOverspend: periodResult.savingsDeductedByOverspend,
        cumulativeSavings,
        doNotTouchTotal,
        safeToSpend,
        canSpendNow: Math.max(0, safeToSpend),
        deficit: Math.max(0, -safeToSpend),
      },
      byKind,
      buckets: periodResult.summaries,
    };
  }
}
