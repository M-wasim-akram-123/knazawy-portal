import type {
  Actor,
  ItemGroupRecord,
  MajorGroupRecord,
  OverGroupRecord,
  UnitOfMeasureRecord,
} from '@knazawy/shared';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import {
  CreateItemGroupDto,
  CreateMajorGroupDto,
  CreateOverGroupDto,
  CreateUomDto,
  UpdateItemGroupDto,
  UpdateMajorGroupDto,
  UpdateOverGroupDto,
  UpdateUomDto,
} from './catalogue.dto';
import { CatalogueService } from './catalogue.service';

@ApiTags('Catalogue')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('catalogue')
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('uoms')
  listUoms(
    @CurrentUser() actor: Actor,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<UnitOfMeasureRecord[]> {
    return this.catalogue.listUoms(actor, includeArchived === 'true');
  }

  @Post('uoms')
  createUom(
    @CurrentUser() actor: Actor,
    @Body() body: CreateUomDto,
  ): Promise<UnitOfMeasureRecord> {
    return this.catalogue.createUom(actor, body);
  }

  @Patch('uoms/:id')
  updateUom(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateUomDto,
  ): Promise<UnitOfMeasureRecord> {
    return this.catalogue.updateUom(actor, id, body);
  }

  @Get('over-groups')
  listOverGroups(
    @CurrentUser() actor: Actor,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<OverGroupRecord[]> {
    return this.catalogue.listOverGroups(actor, includeArchived === 'true');
  }

  @Post('over-groups')
  createOverGroup(
    @CurrentUser() actor: Actor,
    @Body() body: CreateOverGroupDto,
  ): Promise<OverGroupRecord> {
    return this.catalogue.createOverGroup(actor, body);
  }

  @Patch('over-groups/:id')
  updateOverGroup(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateOverGroupDto,
  ): Promise<OverGroupRecord> {
    return this.catalogue.updateOverGroup(actor, id, body);
  }

  @Get('major-groups')
  listMajorGroups(
    @CurrentUser() actor: Actor,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<MajorGroupRecord[]> {
    return this.catalogue.listMajorGroups(actor, includeArchived === 'true');
  }

  @Post('major-groups')
  createMajorGroup(
    @CurrentUser() actor: Actor,
    @Body() body: CreateMajorGroupDto,
  ): Promise<MajorGroupRecord> {
    return this.catalogue.createMajorGroup(actor, body);
  }

  @Patch('major-groups/:id')
  updateMajorGroup(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateMajorGroupDto,
  ): Promise<MajorGroupRecord> {
    return this.catalogue.updateMajorGroup(actor, id, body);
  }

  @Get('item-groups')
  listItemGroups(
    @CurrentUser() actor: Actor,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<ItemGroupRecord[]> {
    return this.catalogue.listItemGroups(actor, includeArchived === 'true');
  }

  @Post('item-groups')
  createItemGroup(
    @CurrentUser() actor: Actor,
    @Body() body: CreateItemGroupDto,
  ): Promise<ItemGroupRecord> {
    return this.catalogue.createItemGroup(actor, body);
  }

  @Patch('item-groups/:id')
  updateItemGroup(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Body() body: UpdateItemGroupDto,
  ): Promise<ItemGroupRecord> {
    return this.catalogue.updateItemGroup(actor, id, body);
  }
}
