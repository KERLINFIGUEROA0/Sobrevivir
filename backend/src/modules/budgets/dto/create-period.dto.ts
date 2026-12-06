import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BucketKind } from '../../../generated/prisma/enums';

export class CreateBucketDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsEnum(BucketKind)
  kind!: BucketKind;

  @IsInt()
  @Min(0)
  allocatedAmount!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number;
}

export class CreatePeriodDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsInt()
  @Min(0)
  baseIncome!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  carryOverBuckets?: boolean;
}
