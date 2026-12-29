import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ReceiptLineDto {
  @IsString()
  @MinLength(1)
  purchaseLineId!: string;

  @IsString()
  @MinLength(1)
  quantity!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  rejectedQuantity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  rejectReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  batchNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  expiresOn?: string;
}

export class CreateReceiptDto {
  @IsString()
  @MinLength(1)
  purchaseId!: string;

  @IsString()
  @MinLength(1)
  locationId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  receivedOn!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  checkedByName?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines!: ReceiptLineDto[];
}
