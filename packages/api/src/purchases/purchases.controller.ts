import type { Actor, ApprovalLevelRecord, PurchaseRecord } from '@knazawy/shared';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import {
  CreateApprovalLevelDto,
  CreatePurchaseDto,
  PurchaseLineDto,
  UpdateApprovalLevelDto,
  UpdatePurchaseDto,
} from './purchases.dto';
import { PurchasesService } from './purchases.service';

@ApiTags('Purchases')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get('approval-levels')
  listApprovalLevels(
    @CurrentUser() actor: Actor,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<ApprovalLevelRecord[]> {
    return this.purchases.listApprovalLevels(actor, includeArchived === 'true');
  }

  @Post('approval-levels')
  createApprovalLevel(
    @CurrentUser() actor: Actor,
    @Body() body: CreateApprovalLevelDto,
  ): Promise<ApprovalLevelRecord> {
    return this.purchases.createApprovalLevel(actor, body);
  }

  @Patch('approval-levels/:id')
  updateApprovalLevel(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateApprovalLevelDto,
  ): Promise<ApprovalLevelRecord> {
    return this.purchases.updateApprovalLevel(actor, id, body);
  }

  @Get()
  list(@CurrentUser() actor: Actor): Promise<PurchaseRecord[]> {
    return this.purchases.list(actor);
  }

  @Get(':id')
  get(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PurchaseRecord> {
    return this.purchases.get(actor, id);
  }

  @Post()
  create(@CurrentUser() actor: Actor, @Body() body: CreatePurchaseDto): Promise<PurchaseRecord> {
    return this.purchases.create(actor, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdatePurchaseDto,
  ): Promise<PurchaseRecord> {
    return this.purchases.update(actor, id, body);
  }

  @Post(':id/lines/:lineId/remove')
  removeLine(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
  ): Promise<PurchaseRecord> {
    return this.purchases.removeLine(actor, id, lineId);
  }

  @Post(':id/lines')
  addLine(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: PurchaseLineDto,
  ): Promise<PurchaseRecord> {
    return this.purchases.addLine(actor, id, body);
  }

  @Post(':id/approve')
  approve(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PurchaseRecord> {
    return this.purchases.approve(actor, id);
  }

  @Post(':id/send')
  send(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PurchaseRecord> {
    return this.purchases.send(actor, id);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PurchaseRecord> {
    return this.purchases.cancel(actor, id);
  }
}
