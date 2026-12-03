import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { BillFiles, createBillStore } from './bill-files';
import { BillsController } from './bills.controller';
import { BillsService } from './bills.service';

@Module({
  imports: [AuthModule],
  controllers: [BillsController],
  providers: [
    BillsService,
    { provide: BillFiles, useFactory: () => new BillFiles(createBillStore()) },
  ],
})
export class BillsModule {}
