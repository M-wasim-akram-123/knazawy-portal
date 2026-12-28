import type { Actor, ReceiptToInvoiceRecord, SupplierInvoiceRecord } from '@knazawy/shared';
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { CreateSupplierInvoiceDto, InvoiceNoteDto } from './supplier-invoices.dto';
import { SupplierInvoicesService } from './supplier-invoices.service';

@ApiTags('Supplier invoices')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('supplier-invoices')
export class SupplierInvoicesController {
  constructor(private readonly invoices: SupplierInvoicesService) {}

  @Get()
  list(@CurrentUser() actor: Actor): Promise<SupplierInvoiceRecord[]> {
    return this.invoices.list(actor);
  }

  @Get('waiting')
  waiting(@CurrentUser() actor: Actor): Promise<ReceiptToInvoiceRecord[]> {
    return this.invoices.waiting(actor);
  }

  @Post()
  create(
    @CurrentUser() actor: Actor,
    @Body() body: CreateSupplierInvoiceDto,
  ): Promise<SupplierInvoiceRecord> {
    return this.invoices.create(actor, body);
  }

  @Post(':id/approve')
  approve(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: InvoiceNoteDto,
  ): Promise<SupplierInvoiceRecord> {
    return this.invoices.approve(actor, id, body.note);
  }

  @Post(':id/post')
  post(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<SupplierInvoiceRecord> {
    return this.invoices.post(actor, id);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: InvoiceNoteDto,
  ): Promise<SupplierInvoiceRecord> {
    return this.invoices.cancel(actor, id, body.note);
  }
}
