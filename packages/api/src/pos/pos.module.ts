import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { StockAlertsModule } from '../stock/stock-alerts.module';

import { PosReportService } from './pos-report.service';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

@Module({
  imports: [AuthModule, LedgerModule, StockAlertsModule],
  controllers: [PosController],
  providers: [PosService, PosReportService],
})
export class PosModule {}
