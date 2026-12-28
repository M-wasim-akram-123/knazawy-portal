import { BASE_UNITS, UOM_CATEGORIES } from '@knazawy/shared';
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateUomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  description!: string;

  @IsIn(UOM_CATEGORIES)
  category!: (typeof UOM_CATEGORIES)[number];

  @IsIn(BASE_UNITS)
  baseUnit!: (typeof BASE_UNITS)[number];

  @IsString()
  @MinLength(1)
  conversionFactor!: string;
}

export class UpdateUomDto extends PartialType(CreateUomDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateOverGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class UpdateOverGroupDto extends PartialType(CreateOverGroupDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateMajorGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  overGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class UpdateMajorGroupDto extends PartialType(CreateMajorGroupDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateItemGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  majorGroupId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class UpdateItemGroupDto extends PartialType(CreateItemGroupDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
