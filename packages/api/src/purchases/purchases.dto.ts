import { ORDER_METHODS } from '@knazawy/shared';
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class PurchaseLineDto {
  @IsString()
  @MinLength(1)
  itemId!: string;

  @IsString()
  @MinLength(1)
  quantity!: string;

  @IsString()
  @MinLength(1)
  unitPrice!: string;
}

export class CreatePurchaseDto {
  @IsString()
  @MinLength(1)
  supplierId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  orderedOn!: string;

  @IsOptional()
  @IsIn(ORDER_METHODS)
  orderMethod?: (typeof ORDER_METHODS)[number];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines!: PurchaseLineDto[];
}

export class CreateApprovalLevelDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  levelNumber!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  approverName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  documentType?: string;
}

export class UpdateApprovalLevelDto extends PartialType(CreateApprovalLevelDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
