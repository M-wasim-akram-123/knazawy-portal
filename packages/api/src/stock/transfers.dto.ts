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

import { ItemQuantityDto, RequisitionQuantityDto } from './requisitions.dto';

export class CreateTransferDto {
  @IsString()
  @MinLength(1)
  fromLocationId!: string;

  @IsString()
  @MinLength(1)
  toLocationId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  sentOn!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ItemQuantityDto)
  lines!: ItemQuantityDto[];
}

export class ReceiveTransferDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  receivedOn!: string;

  /** What arrived, for lines that did not arrive in full. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequisitionQuantityDto)
  lines?: RequisitionQuantityDto[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  differenceNote?: string;
}
