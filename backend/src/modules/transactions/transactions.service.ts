import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toCopBigInt, toCopNumber } from '../../common/utils/money';
import { PrismaService } from '../../database/prisma.service';
import type { BudgetBucket, Transaction } from '../../generated/prisma/client';
import { BucketKind, TransactionType } from '../../generated/prisma/enums';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { ListTransactionsDto } from './dto/list-transactions.dto';

export interface SerializedTransaction {
  id: string;
  periodId: string;
  bucketId: string | null;
  type: Transaction['type'];
  amount: number;
  description: string;
  occurredAt: Date;
  createdAt: Date;
  bucket: Pick<BudgetBucket, 'id' | 'name' | 'kind'> | null;
}

export interface TransactionAlerts {
  touchesSavings: boolean;
  exceedsBucketAllocation: boolean;
  warning: string | null;
}

export interface CreatedTransactionResult {
  transaction: SerializedTransaction;
  alerts: TransactionAlerts;
}

/**
 * Manages user income and expense transactions within budget periods and buckets.
 */
@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    dto: CreateTransactionDto,
  ): Promise<CreatedTransactionResult> {
    const period = await this.prisma.budgetPeriod.findFirst({
      where: { id: dto.periodId, userId },
    });
    if (!period) {
      throw new NotFoundException('Budget period not found');
    }

    if (dto.type === TransactionType.INCOME && dto.bucketId) {
      throw new BadRequestException(
        'Income transactions cannot target a specific bucket',
      );
    }

    let targetBucket: BudgetBucket | null = null;
    if (dto.bucketId) {
      targetBucket = await this.prisma.budgetBucket.findFirst({
        where: { id: dto.bucketId, userId },
      });
      if (!targetBucket) {
        throw new NotFoundException('Budget bucket not found');
      }
      if (targetBucket.periodId !== dto.periodId) {
        throw new BadRequestException(
          'Bucket does not belong to the specified period',
        );
      }
    }

    const alerts = await this.evaluateExpenseAlerts(userId, dto, targetBucket);

    const created = await this.prisma.transaction.create({
      data: {
        userId,
        periodId: dto.periodId,
        bucketId: dto.bucketId ?? null,
        type: dto.type,
        amount: toCopBigInt(dto.amount),
        description: dto.description.trim(),
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
      },
      include: {
        bucket: { select: { id: true, name: true, kind: true } },
      },
    });

    return {
      transaction: this.serializeTransaction(created),
      alerts,
    };
  }

  async findAll(
    userId: string,
    query: ListTransactionsDto,
  ): Promise<SerializedTransaction[]> {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        userId,
        periodId: query.periodId,
        bucketId: query.bucketId,
        type: query.type,
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        bucket: { select: { id: true, name: true, kind: true } },
      },
    });

    return transactions.map((item) => this.serializeTransaction(item));
  }

  async remove(userId: string, transactionId: string): Promise<void> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Transaction not found');
    }

    await this.prisma.transaction.delete({ where: { id: transactionId } });
  }

  private async evaluateExpenseAlerts(
    userId: string,
    dto: CreateTransactionDto,
    bucket: BudgetBucket | null,
  ): Promise<TransactionAlerts> {
    if (dto.type !== TransactionType.EXPENSE || !bucket) {
      return {
        touchesSavings: false,
        exceedsBucketAllocation: false,
        warning: null,
      };
    }

    const touchesSavings = bucket.kind === BucketKind.SAVINGS;
    const spentAgg = await this.prisma.transaction.aggregate({
      where: {
        userId,
        bucketId: bucket.id,
        type: TransactionType.EXPENSE,
      },
      _sum: { amount: true },
    });

    const spentBefore = toCopNumber(spentAgg._sum.amount ?? 0n);
    const allocated = toCopNumber(bucket.allocatedAmount);
    const nextSpent = spentBefore + dto.amount;
    const exceedsBucketAllocation = nextSpent > allocated;
    const excessAmount = Math.max(0, nextSpent - allocated);

    let hasSavingsInPeriod = false;
    if (exceedsBucketAllocation && !touchesSavings) {
      const savingsCount = await this.prisma.budgetBucket.count({
        where: {
          userId,
          periodId: bucket.periodId,
          kind: BucketKind.SAVINGS,
        },
      });
      hasSavingsInPeriod = savingsCount > 0;
    }

    const warnings: string[] = [];
    if (touchesSavings) {
      warnings.push(
        `Este gasto toca el sobre de ahorro protegido "${bucket.name}".`,
      );
    }
    if (exceedsBucketAllocation) {
      if (!touchesSavings && hasSavingsInPeriod) {
        const formattedExcess = new Intl.NumberFormat('es-CO', {
          style: 'currency',
          currency: 'COP',
          maximumFractionDigits: 0,
        }).format(excessAmount);
        warnings.push(
          `Superaste el tope de "${bucket.name}" (exceso acumulado: ${formattedExcess}). El excedente se descuenta de tus Ahorros.`,
        );
      } else {
        warnings.push(
          `Con este gasto superas el presupuesto asignado a "${bucket.name}".`,
        );
      }
    }

    return {
      touchesSavings,
      exceedsBucketAllocation,
      warning: warnings.length > 0 ? warnings.join(' ') : null,
    };
  }

  private serializeTransaction(
    transaction: Transaction & {
      bucket: Pick<BudgetBucket, 'id' | 'name' | 'kind'> | null;
    },
  ): SerializedTransaction {
    return {
      id: transaction.id,
      periodId: transaction.periodId,
      bucketId: transaction.bucketId,
      type: transaction.type,
      amount: toCopNumber(transaction.amount),
      description: transaction.description,
      occurredAt: transaction.occurredAt,
      createdAt: transaction.createdAt,
      bucket: transaction.bucket,
    };
  }
}
