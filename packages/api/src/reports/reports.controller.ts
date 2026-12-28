import type {
  Actor,
  CountVarianceRow,
  InventoryDashboardSummary,
  IssueReportRow,
  PurchaseReportRow,
  ReceivingReportRow,
  StockValuationRow,
  TransferReportRow,
} from '@knazawy/shared';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('inventory-dashboard')
  inventoryDashboard(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<InventoryDashboardSummary> {
    return this.reports.inventoryDashboard(actor, { from, to });
  }

  @Get('purchases')
  purchaseReport(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('supplierId') supplierId?: string,
  ): Promise<PurchaseReportRow[]> {
    return this.reports.purchaseReport(actor, { from, to, supplierId });
  }

  @Get('receiving')
  receivingReport(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('supplierId') supplierId?: string,
  ): Promise<ReceivingReportRow[]> {
    return this.reports.receivingReport(actor, { from, to, supplierId });
  }

  @Get('stock-valuation')
  stockValuationReport(
    @CurrentUser() actor: Actor,
    @Query('locationId') locationId?: string,
  ): Promise<StockValuationRow[]> {
    return this.reports.stockValuationReport(actor, locationId);
  }

  @Get('issues')
  issueReport(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<IssueReportRow[]> {
    return this.reports.issueReport(actor, { from, to });
  }

  @Get('transfers')
  transferReport(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<TransferReportRow[]> {
    return this.reports.transferReport(actor, { from, to });
  }

  @Get('count-variance')
  countVarianceReport(
    @CurrentUser() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<CountVarianceRow[]> {
    return this.reports.countVarianceReport(actor, { from, to });
  }
}
