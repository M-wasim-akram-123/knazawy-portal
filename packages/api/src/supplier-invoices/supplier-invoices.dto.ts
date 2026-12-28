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

export class SupplierInvoiceLineDto {
  @IsString()
  @MinLength(1)
  receiptLineId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  quantity!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  unitPrice!: string;
}

export class CreateSupplierInvoiceDto {
  @IsString()
  @MinLength(1)
  receiptId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  invoiceNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10)
  invoiceDate!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  discount!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  vat!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SupplierInvoiceLineDto)
  lines!: SupplierInvoiceLineDto[];
}

export class InvoiceNoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}
