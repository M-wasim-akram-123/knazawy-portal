import type {
  Actor,
  PosCheckRecord,
  PosCheckSummary,
  PosCheckWithTickets,
  PosFloorRecord,
  PosOpenStayRecord,
  SalesReport,
} from '@knazawy/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { PosReportService } from './pos-report.service';
import {
  AddDiscountDto,
  AddLineDto,
  ListChecksQueryDto,
  OpenCheckDto,
  SettleDto,
  TransferDto,
  UpdateLineDto,
  VoidDto,
} from './pos.dto';
import { PosService } from './pos.service';

@ApiTags('Restaurant till')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('pos')
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly reports: PosReportService,
  ) {}

  @Get('report')
  report(
    @CurrentUser() actor: Actor,
    @Query('outletId') outletId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<SalesReport> {
    return this.reports.report(actor, { outletId, from, to });
  }

  @Get('outlets/:id/floor')
  floor(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosFloorRecord> {
    return this.pos.floor(actor, id);
  }

  @Get('rooms/open-stays')
  openStays(@CurrentUser() actor: Actor): Promise<PosOpenStayRecord[]> {
    return this.pos.openStays(actor);
  }

  @Get('checks')
  list(
    @CurrentUser() actor: Actor,
    @Query() query: ListChecksQueryDto,
  ): Promise<PosCheckSummary[]> {
    return this.pos.list(actor, query);
  }

  @Get('checks/:id')
  get(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosCheckRecord> {
    return this.pos.get(actor, id);
  }

  @Post('checks')
  open(@CurrentUser() actor: Actor, @Body() body: OpenCheckDto): Promise<PosCheckRecord> {
    return this.pos.open(actor, body);
  }

  @Post('checks/:id/lines')
  addLine(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: AddLineDto,
  ): Promise<PosCheckRecord> {
    return this.pos.addLine(actor, id, body);
  }

  @Patch('checks/:id/lines/:lineId')
  updateLine(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Body() body: UpdateLineDto,
  ): Promise<PosCheckRecord> {
    return this.pos.updateLine(actor, id, lineId, body);
  }

  @Post('checks/:id/lines/:lineId/void')
  @HttpCode(200)
  voidLine(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Body() body: VoidDto,
  ): Promise<PosCheckRecord> {
    return this.pos.voidLine(actor, id, lineId, body);
  }

  @Post('checks/:id/send')
  @HttpCode(200)
  send(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosCheckWithTickets> {
    return this.pos.send(actor, id);
  }

  @Post('checks/:id/discounts')
  addDiscount(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: AddDiscountDto,
  ): Promise<PosCheckRecord> {
    return this.pos.addDiscount(actor, id, body);
  }

  @Delete('checks/:id/discounts/:discountId')
  removeDiscount(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Param('discountId') discountId: string,
  ): Promise<PosCheckRecord> {
    return this.pos.removeDiscount(actor, id, discountId);
  }

  @Post('checks/:id/bill')
  @HttpCode(200)
  bill(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosCheckWithTickets> {
    return this.pos.bill(actor, id);
  }

  @Post('checks/:id/settle')
  @HttpCode(200)
  settle(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: SettleDto,
  ): Promise<PosCheckWithTickets> {
    return this.pos.settle(actor, id, body);
  }

  @Post('checks/:id/void')
  @HttpCode(200)
  voidCheck(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: VoidDto,
  ): Promise<PosCheckRecord> {
    return this.pos.voidCheck(actor, id, body);
  }

  @Post('checks/:id/transfer')
  @HttpCode(200)
  transfer(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: TransferDto,
  ): Promise<PosCheckRecord> {
    return this.pos.transfer(actor, id, body);
  }
}
