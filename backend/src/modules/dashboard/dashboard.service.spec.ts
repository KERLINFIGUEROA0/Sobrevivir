import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { BucketKind } from '../../generated/prisma/enums';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let dashboardService: DashboardService;

  const mockPrisma = {
    budgetPeriod: {
      findFirst: jest.fn(),
    },
    budgetBucket: {
      findMany: jest.fn(),
    },
    transaction: {
      aggregate: jest.fn(),
      groupBy: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    dashboardService = module.get<DashboardService>(DashboardService);
  });

  it('throws NotFoundException when user has no active period', async () => {
    mockPrisma.budgetPeriod.findFirst.mockResolvedValue(null);

    await expect(dashboardService.getSummary('user-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('calculates pending obligations, protected savings, and safe-to-spend COP accurately', async () => {
    const buckets = [
      {
        id: 'b-rent',
        periodId: 'period-1',
        name: 'Arriendo',
        kind: BucketKind.OBLIGATION,
        allocatedAmount: 1_200_000n,
        dueDay: 5,
      },
      {
        id: 'b-bills',
        periodId: 'period-1',
        name: 'Recibos',
        kind: BucketKind.OBLIGATION,
        allocatedAmount: 300_000n,
        dueDay: 15,
      },
      {
        id: 'b-lunch',
        periodId: 'period-1',
        name: 'Almuerzos',
        kind: BucketKind.ESSENTIAL,
        allocatedAmount: 400_000n,
        dueDay: null,
      },
      {
        id: 'b-save',
        periodId: 'period-1',
        name: 'Ahorros',
        kind: BucketKind.SAVINGS,
        allocatedAmount: 600_000n,
        dueDay: null,
      },
      {
        id: 'b-free',
        periodId: 'period-1',
        name: 'Libre',
        kind: BucketKind.DISCRETIONARY,
        allocatedAmount: 300_000n,
        dueDay: null,
      },
    ];

    mockPrisma.budgetPeriod.findFirst.mockResolvedValue({
      id: 'period-1',
      name: 'Diciembre 2026',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-31'),
      baseIncome: 3_000_000n,
      isActive: true,
      buckets,
    });
    mockPrisma.budgetBucket.findMany.mockResolvedValue(buckets);

    mockPrisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 0n } })
      .mockResolvedValueOnce({ _sum: { amount: 1_350_000n } });

    mockPrisma.transaction.groupBy.mockResolvedValue([
      { bucketId: 'b-rent', _sum: { amount: 1_200_000n } },
      { bucketId: 'b-lunch', _sum: { amount: 100_000n } },
      { bucketId: 'b-free', _sum: { amount: 50_000n } },
    ]);

    const summary = await dashboardService.getSummary('user-1');

    expect(summary.totals).toMatchObject({
      totalIncome: 3_000_000,
      totalAllocated: 2_800_000,
      unallocatedIncome: 200_000,
      isOverAllocated: false,
      totalSpent: 1_350_000,
      cashRemaining: 1_650_000,
    });

    expect(summary.guidance).toEqual({
      mustPayPending: 300_000,
      essentialsRemaining: 300_000,
      savingsProtected: 600_000,
      savingsDeductedByOverspend: 0,
      cumulativeSavings: 600_000,
      doNotTouchTotal: 1_200_000,
      safeToSpend: 450_000,
      canSpendNow: 450_000,
      deficit: 0,
    });
  });

  it('deducts overspending in discretionary/variable buckets from protected savings and tracks cumulative savings', async () => {
    const activeBuckets = [
      {
        id: 'b-rent',
        periodId: 'period-2',
        name: 'Arriendo',
        kind: BucketKind.OBLIGATION,
        allocatedAmount: 490_000n,
        dueDay: 5,
      },
      {
        id: 'b-save',
        periodId: 'period-2',
        name: 'Ahorros',
        kind: BucketKind.SAVINGS,
        allocatedAmount: 700_000n,
        dueDay: null,
      },
      {
        id: 'b-free',
        periodId: 'period-2',
        name: 'Libre',
        kind: BucketKind.DISCRETIONARY,
        allocatedAmount: 500_000n,
        dueDay: null,
      },
    ];

    const previousPeriodBuckets = [
      {
        id: 'b-prev-save',
        periodId: 'period-1',
        name: 'Ahorros',
        kind: BucketKind.SAVINGS,
        allocatedAmount: 700_000n,
        dueDay: null,
      },
    ];

    mockPrisma.budgetPeriod.findFirst.mockResolvedValue({
      id: 'period-2',
      name: 'Enero 2027',
      startDate: new Date('2027-01-01'),
      endDate: new Date('2027-01-31'),
      baseIncome: 1_690_000n,
      isActive: true,
      buckets: activeBuckets,
    });
    mockPrisma.budgetBucket.findMany.mockResolvedValue([
      ...activeBuckets,
      ...previousPeriodBuckets,
    ]);

    mockPrisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 0n } })
      .mockResolvedValueOnce({ _sum: { amount: 600_000n } });

    mockPrisma.transaction.groupBy.mockResolvedValue([
      { bucketId: 'b-free', _sum: { amount: 600_000n } },
    ]);

    const summary = await dashboardService.getSummary('user-1');

    const freeBucket = summary.buckets.find((b) => b.name === 'Libre');
    const saveBucket = summary.buckets.find((b) => b.name === 'Ahorros');

    expect(freeBucket).toMatchObject({
      allocatedAmount: 500_000,
      spentAmount: 600_000,
      remainingAmount: 0,
      overspentAmount: 100_000,
      isOverBudget: true,
    });

    expect(saveBucket).toMatchObject({
      allocatedAmount: 700_000,
      overflowDeducted: 100_000,
      remainingAmount: 600_000,
    });

    expect(summary.guidance).toMatchObject({
      mustPayPending: 490_000,
      savingsProtected: 600_000,
      savingsDeductedByOverspend: 100_000,
      cumulativeSavings: 1_300_000,
      canSpendNow: 0,
      deficit: 0,
    });
  });
});
