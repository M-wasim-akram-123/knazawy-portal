import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { PosSetupController } from './pos-setup.controller';
import { PosSetupService } from './pos-setup.service';

@Module({
  imports: [AuthModule],
  controllers: [PosSetupController],
  providers: [PosSetupService],
  exports: [PosSetupService],
})
export class PosSetupModule {}
