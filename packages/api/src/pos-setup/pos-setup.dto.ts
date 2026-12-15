import {
  POS_REASON_KINDS,
  ROUND_OFF_STEPS,
  type PosReasonKind,
  type RoundOffStep,
} from '@knazawy/shared';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const PERCENT = /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/;
const MONEY = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdatePosSettingsDto {
  @Matches(PERCENT, { message: 'VAT rate must be a percentage from 0 to 100.' })
  vatRatePercent!: string;

  @IsBoolean()
  pricesIncludeVat!: boolean;

  @Matches(PERCENT, { message: 'The cashier discount limit must be a percentage.' })
  cashierDiscountLimitPercent!: string;

  @Matches(PERCENT, { message: 'The highest discount must be a percentage.' })
  maxDiscountPercent!: string;

  @IsBoolean()
  voidAfterKotNeedsApproval!: boolean;

  @IsBoolean()
  complimentaryNeedsApproval!: boolean;

  @IsIn(ROUND_OFF_STEPS)
  roundOffStep!: RoundOffStep;

  @IsString()
  @MaxLength(120)
  sellerName!: string;

  @IsString()
  @MaxLength(120)
  sellerNameAr!: string;

  @IsString()
  @MaxLength(15)
  vatNumber!: string;

  @IsString()
  @MaxLength(200)
  receiptFooter!: string;
}

export class CreateOutletDto {
  @IsString()
  @MaxLength(20)
  code!: string;

  @IsString()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @IsString()
  @MaxLength(40)
  kitchenLocationId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  receiptPrinter?: string;
}

export class UpdateOutletDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kitchenLocationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  receiptPrinter?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateTableDto {
  @IsString()
  @MaxLength(40)
  area!: string;

  @IsString()
  @MaxLength(40)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(50)
  seats!: number;
}

export class UpdateTableDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  area?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  seats?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateSessionDto {
  @IsString()
  @MaxLength(40)
  name!: string;

  @Matches(CLOCK, { message: 'Use HH:MM times, such as 12:00.' })
  startsAt!: string;

  @Matches(CLOCK, { message: 'Use HH:MM times, such as 12:00.' })
  endsAt!: string;
}

export class UpdateSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @Matches(CLOCK, { message: 'Use HH:MM times, such as 12:00.' })
  startsAt?: string;

  @IsOptional()
  @Matches(CLOCK, { message: 'Use HH:MM times, such as 12:00.' })
  endsAt?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateStationDto {
  @IsString()
  @MaxLength(40)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  printer?: string;
}

export class UpdateStationDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  printer?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateMenuItemDto {
  @IsString()
  @MaxLength(40)
  recipeId!: string;

  @IsString()
  @MaxLength(20)
  code!: string;

  @IsString()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @IsString()
  @MaxLength(40)
  category!: string;

  @Matches(MONEY, { message: 'Enter the price in SAR, such as 25.00.' })
  price!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  stationId?: string;
}

export class UpdateMenuItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @Matches(MONEY, { message: 'Enter the price in SAR, such as 25.00.' })
  price?: string;

  /** An empty string takes the item off every station: no kitchen ticket. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  stationId?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateWaiterDto {
  @IsString()
  @MaxLength(80)
  name!: string;
}

export class UpdateWaiterDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateReasonDto {
  @IsIn(POS_REASON_KINDS)
  kind!: PosReasonKind;

  @IsString()
  @MaxLength(80)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  labelAr?: string;
}

export class UpdateReasonDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  labelAr?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
