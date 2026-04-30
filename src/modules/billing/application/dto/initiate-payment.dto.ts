import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { PaymentType } from '@shared/enums/domain.enums';

export class InitiatePaymentDto {
  @IsEnum(PaymentType)
  type: PaymentType;

  @Type(() => Number)
  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  franchiseId?: string;

  @IsOptional()
  @Type(() => Number)
  orderId?: number;

  @IsOptional()
  acquirerData?: Record<string, unknown>;
}
