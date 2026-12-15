import type {
  Actor,
  DiningTableRecord,
  KitchenStationRecord,
  MealSessionRecord,
  OutletRecord,
  PosMenuItemRecord,
  PosReasonRecord,
  PosSettingsRecord,
  PosWaiterRecord,
} from '@knazawy/shared';
import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import {
  CreateMenuItemDto,
  CreateOutletDto,
  CreateReasonDto,
  CreateSessionDto,
  CreateStationDto,
  CreateTableDto,
  CreateWaiterDto,
  UpdateMenuItemDto,
  UpdateOutletDto,
  UpdatePosSettingsDto,
  UpdateReasonDto,
  UpdateSessionDto,
  UpdateStationDto,
  UpdateTableDto,
  UpdateWaiterDto,
} from './pos-setup.dto';
import { PosSetupService } from './pos-setup.service';

@ApiTags('Sales set-up')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('pos')
export class PosSetupController {
  constructor(private readonly setup: PosSetupService) {}

  @Get('settings')
  settings(@CurrentUser() actor: Actor): Promise<PosSettingsRecord> {
    return this.setup.getSettings(actor);
  }

  @Put('settings')
  saveSettings(
    @CurrentUser() actor: Actor,
    @Body() body: UpdatePosSettingsDto,
  ): Promise<PosSettingsRecord> {
    return this.setup.updateSettings(actor, body);
  }

  @Get('outlets')
  outlets(@CurrentUser() actor: Actor): Promise<OutletRecord[]> {
    return this.setup.listOutlets(actor);
  }

  @Post('outlets')
  createOutlet(@CurrentUser() actor: Actor, @Body() body: CreateOutletDto): Promise<OutletRecord> {
    return this.setup.createOutlet(actor, body);
  }

  @Patch('outlets/:id')
  updateOutlet(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateOutletDto,
  ): Promise<OutletRecord> {
    return this.setup.updateOutlet(actor, id, body);
  }

  @Get('outlets/:id/tables')
  tables(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<DiningTableRecord[]> {
    return this.setup.listTables(actor, id);
  }

  @Post('outlets/:id/tables')
  createTable(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateTableDto,
  ): Promise<DiningTableRecord> {
    return this.setup.createTable(actor, id, body);
  }

  @Patch('tables/:id')
  updateTable(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateTableDto,
  ): Promise<DiningTableRecord> {
    return this.setup.updateTable(actor, id, body);
  }

  @Get('outlets/:id/sessions')
  sessions(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<MealSessionRecord[]> {
    return this.setup.listSessions(actor, id);
  }

  @Post('outlets/:id/sessions')
  createSession(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateSessionDto,
  ): Promise<MealSessionRecord> {
    return this.setup.createSession(actor, id, body);
  }

  @Patch('sessions/:id')
  updateSession(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateSessionDto,
  ): Promise<MealSessionRecord> {
    return this.setup.updateSession(actor, id, body);
  }

  @Get('outlets/:id/stations')
  stations(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<KitchenStationRecord[]> {
    return this.setup.listStations(actor, id);
  }

  @Post('outlets/:id/stations')
  createStation(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateStationDto,
  ): Promise<KitchenStationRecord> {
    return this.setup.createStation(actor, id, body);
  }

  @Patch('stations/:id')
  updateStation(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateStationDto,
  ): Promise<KitchenStationRecord> {
    return this.setup.updateStation(actor, id, body);
  }

  @Get('outlets/:id/menu')
  menu(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosMenuItemRecord[]> {
    return this.setup.listMenu(actor, id);
  }

  @Post('outlets/:id/menu')
  createMenuItem(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateMenuItemDto,
  ): Promise<PosMenuItemRecord> {
    return this.setup.createMenuItem(actor, id, body);
  }

  @Patch('menu/:id')
  updateMenuItem(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateMenuItemDto,
  ): Promise<PosMenuItemRecord> {
    return this.setup.updateMenuItem(actor, id, body);
  }

  @Get('outlets/:id/waiters')
  waiters(@CurrentUser() actor: Actor, @Param('id') id: string): Promise<PosWaiterRecord[]> {
    return this.setup.listWaiters(actor, id);
  }

  @Post('outlets/:id/waiters')
  createWaiter(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateWaiterDto,
  ): Promise<PosWaiterRecord> {
    return this.setup.createWaiter(actor, id, body);
  }

  @Patch('waiters/:id')
  updateWaiter(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateWaiterDto,
  ): Promise<PosWaiterRecord> {
    return this.setup.updateWaiter(actor, id, body);
  }

  @Get('reasons')
  reasons(@CurrentUser() actor: Actor): Promise<PosReasonRecord[]> {
    return this.setup.listReasons(actor);
  }

  @Post('reasons')
  createReason(
    @CurrentUser() actor: Actor,
    @Body() body: CreateReasonDto,
  ): Promise<PosReasonRecord> {
    return this.setup.createReason(actor, body);
  }

  @Patch('reasons/:id')
  updateReason(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateReasonDto,
  ): Promise<PosReasonRecord> {
    return this.setup.updateReason(actor, id, body);
  }
}
