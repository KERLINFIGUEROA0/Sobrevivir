import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { TransactionType } from '../../../generated/prisma/enums';

export class CreateTransactionDto {
  @IsUUID()
  periodId!: string;

  @IsOptional()
  @IsUUID()
  bucketId?: string;

  @IsEnum(TransactionType)
  type!: TransactionType;

  @IsInt()
  @Min(1)
  amount!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  description!: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}
