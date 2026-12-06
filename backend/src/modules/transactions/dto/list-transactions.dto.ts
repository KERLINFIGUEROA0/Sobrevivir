import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { TransactionType } from '../../../generated/prisma/enums';

export class ListTransactionsDto {
  @IsOptional()
  @IsUUID()
  periodId?: string;

  @IsOptional()
  @IsUUID()
  bucketId?: string;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;
}
