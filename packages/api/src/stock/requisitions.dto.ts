import { ADJUSTMENT_TYPES } from '@knazawy/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ItemQuantityDto {
  @IsString()
  @MinLength(1)
  itemId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  quantity!: string;

  /** The unit the quantity is in. Left out means the item's base unit. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  unitCode?: string;
}

export class CreateRequisitionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  department!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  requestedOn!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ItemQuantityDto)
  lines!: ItemQuantityDto[];
}

export class RequisitionQuantityDto {
  @IsString()
  @MinLength(1)
  lineId!: string;

  /** In the item's base unit. */
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  quantity!: string;
}

export class DecisionDto {
  @IsBoolean()
  approve!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class DecideRequisitionDto extends DecisionDto {
  /** Approved quantities. A line left out is approved as asked. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequisitionQuantityDto)
  lines?: RequisitionQuantityDto[];
}

export class IssueRequisitionDto {
  @IsString()
  @MinLength(1)
  locationId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  issuedOn!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  receivedByName!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RequisitionQuantityDto)
  lines!: RequisitionQuantityDto[];
}

export class CreateAdjustmentDto {
  @IsString()
  @MinLength(1)
  locationId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  adjustedOn!: string;

  @IsIn(ADJUSTMENT_TYPES)
  type!: (typeof ADJUSTMENT_TYPES)[number];

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ItemQuantityDto)
  lines!: ItemQuantityDto[];
}
