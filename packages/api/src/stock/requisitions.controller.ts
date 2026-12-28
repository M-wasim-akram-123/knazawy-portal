import type { Actor, AdjustmentRecord, RequisitionRecord } from '@knazawy/shared';
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { AdjustmentsService } from './adjustments.service';
import {
  CreateAdjustmentDto,
  CreateRequisitionDto,
  DecideRequisitionDto,
  DecisionDto,
  IssueRequisitionDto,
} from './requisitions.dto';
import { RequisitionsService } from './requisitions.service';

@ApiTags('Store requests')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('stock/requisitions')
export class RequisitionsController {
  constructor(private readonly requisitions: RequisitionsService) {}

  @Get()
  list(@CurrentUser() actor: Actor): Promise<RequisitionRecord[]> {
    return this.requisitions.list(actor);
  }

  @Get('departments')
  departments(@CurrentUser() actor: Actor): Promise<string[]> {
    return this.requisitions.departments(actor);
  }

  @Post()
  create(
    @CurrentUser() actor: Actor,
    @Body() body: CreateRequisitionDto,
  ): Promise<RequisitionRecord> {
    return this.requisitions.create(actor, body);
  }

  @Post(':id/decide')
  decide(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: DecideRequisitionDto,
  ): Promise<RequisitionRecord> {
    return this.requisitions.decide(actor, id, body);
  }

  @Post(':id/issue')
  issue(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: IssueRequisitionDto,
  ): Promise<RequisitionRecord> {
    return this.requisitions.issue(actor, id, body);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<RequisitionRecord> {
    return this.requisitions.cancel(actor, id);
  }
}

@ApiTags('Stock adjustments')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('stock/adjustments')
export class AdjustmentsController {
  constructor(private readonly adjustments: AdjustmentsService) {}

  @Get()
  list(@CurrentUser() actor: Actor): Promise<AdjustmentRecord[]> {
    return this.adjustments.list(actor);
  }

  @Post()
  create(
    @CurrentUser() actor: Actor,
    @Body() body: CreateAdjustmentDto,
  ): Promise<AdjustmentRecord> {
    return this.adjustments.create(actor, body);
  }

  @Post(':id/decide')
  decide(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: DecisionDto,
  ): Promise<AdjustmentRecord> {
    return this.adjustments.decide(actor, id, body);
  }
}
