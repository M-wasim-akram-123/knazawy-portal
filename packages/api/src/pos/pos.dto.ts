import {
  DISCOUNT_KINDS,
  DISCOUNT_SCOPES,
  POS_CHECK_MODES,
  POS_CHECK_STATUSES,
  POS_TENDERS,
  type DiscountKind,
  type DiscountScope,
  type PosCheckMode,
  type PosCheckStatus,
  type PosTender,
} from '@knazawy/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const MONEY = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;

/** A manager's own email and password, typed at the till to approve one action. */
export class ApprovalDto {
  @IsEmail({}, { message: "Enter the manager's email." })
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(1, { message: "Enter the manager's password." })
  @MaxLength(200)
  password!: string;
}

export class ListChecksQueryDto {
  @IsOptional()
  @IsString()
  outletId?: string;

  @IsOptional()
  @IsIn(POS_CHECK_STATUSES)
  status?: PosCheckStatus;
}

export class OpenCheckDto {
  @IsString()
  @MinLength(1)
  outletId!: string;

  @IsIn(POS_CHECK_MODES)
  mode!: PosCheckMode;

  @IsOptional()
  @IsString()
  tableId?: string;

  @IsOptional()
  @IsString()
  waiterId?: string;

  @IsInt({ message: 'Covers must be a whole number from 1 to 99.' })
  @Min(1)
  @Max(99)
  covers!: number;
}

export class AddLineDto {
  @IsString()
  @MinLength(1)
  menuItemId!: string;

  @IsInt({ message: 'A quantity must be a whole number from 1 to 999.' })
  @Min(1)
  @Max(999)
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  note?: string;
}

export class UpdateLineDto {
  @IsOptional()
  @IsInt({ message: 'A quantity must be a whole number from 1 to 999.' })
  @Min(1)
  @Max(999)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  note?: string;
}

export class VoidDto {
  @IsString()
  @MinLength(1, { message: 'Choose a reason.' })
  reasonId!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalDto)
  approval?: ApprovalDto;
}

export class AddDiscountDto {
  @IsIn(DISCOUNT_SCOPES)
  scope!: DiscountScope;

  @IsIn(DISCOUNT_KINDS)
  kind!: DiscountKind;

  @Matches(MONEY, { message: 'Enter the discount as a number with up to 2 decimals.' })
  value!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  lineId?: string;

  @IsString()
  @MinLength(1, { message: 'Choose a reason.' })
  reasonId!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalDto)
  approval?: ApprovalDto;
}

export class PaymentDto {
  @IsIn(POS_TENDERS)
  tender!: PosTender;

  @Matches(MONEY, { message: 'Enter each payment as an amount in SAR.' })
  amount!: string;

  @IsOptional()
  @Matches(MONEY, { message: 'Enter the cash received as an amount in SAR.' })
  tendered?: string;

  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'Enter the last 4 digits of the card.' })
  cardLast4?: string;

  @IsOptional()
  @IsString()
  roomStayId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  guestName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  reference?: string;
}

export class SettleDto {
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => PaymentDto)
  payments!: PaymentDto[];
}

export class TransferDto {
  @IsString()
  @MinLength(1, { message: 'Choose a free table.' })
  tableId!: string;
}
