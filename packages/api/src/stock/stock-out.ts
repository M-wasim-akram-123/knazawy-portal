import { BASE_UNIT_LABELS, unitFactor } from '@knazawy/shared';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, type Item, type StockLayer } from '@prisma/client';

import { parsePositiveDecimal } from '../common/decimal';

import { drawFifo } from './fifo';

export interface StockOutInput {
  organisationId: string;
  item: Pick<Item, 'id' | 'name' | 'baseUnit'>;
  location: { id: string; name: string };
  quantity: Prisma.Decimal;
  movement: Pick<
    Prisma.StockMovementUncheckedCreateInput,
    'type' | 'issueId' | 'issueLineId' | 'transferId' | 'adjustmentLineId'
  >;
  /** Take only from batches whose last good day is before this one. */
  expiredBefore?: Date;
}

/** Takes stock out of a location, oldest cost layer first, and writes a movement per layer. */
export async function takeStock(
  tx: Prisma.TransactionClient,
  input: StockOutInput,
): Promise<{
  cost: Prisma.Decimal;
  draws: Array<{ source: StockLayer; quantityBase: Prisma.Decimal; unitCost: Prisma.Decimal }>;
}> {
  const layers = await tx.stockLayer.findMany({
    where: {
      organisationId: input.organisationId,
      itemId: input.item.id,
      locationId: input.location.id,
      quantityBase: { gt: 0 },
      ...(input.expiredBefore ? { expiresOn: { lt: input.expiredBefore } } : {}),
    },
    orderBy: [{ receivedOn: 'asc' }, { createdAt: 'asc' }],
  });
  if (input.expiredBefore && layers.length === 0) {
    throw new BadRequestException(
      `No expired ${input.item.name} is in ${input.location.name}. Record it as wastage instead.`,
    );
  }
  const plan = drawFifo(layers, input.quantity, {
    item: input.item.name,
    location: input.location.name,
    unit: BASE_UNIT_LABELS[input.item.baseUnit],
  });
  const draws = [];
  for (const draw of plan.draws) {
    const source = layers.find((layer) => layer.id === draw.layerId)!;
    const taken = await tx.stockLayer.updateMany({
      where: { id: draw.layerId, quantityBase: { gte: draw.quantityBase } },
      data: { quantityBase: { decrement: draw.quantityBase } },
    });
    if (taken.count !== 1) {
      throw new ConflictException('Stock just changed. Check the quantity and try again.');
    }
    await tx.stockMovement.create({
      data: {
        organisationId: input.organisationId,
        itemId: input.item.id,
        locationId: input.location.id,
        layerId: draw.layerId,
        quantityBase: draw.quantityBase.neg(),
        unitCost: draw.unitCost,
        ...input.movement,
      },
    });
    draws.push({ source, quantityBase: draw.quantityBase, unitCost: draw.unitCost });
  }
  return { cost: plan.cost, draws };
}

export interface RequestedLine {
  item: Item;
  quantity: Prisma.Decimal;
  unitCode: string;
  quantityBase: Prisma.Decimal;
}

/**
 * Reads item lines typed in any unit that fits the item, such as 250 GM of a KG item, and
 * works out the base quantity. A line without a unit is already in the base unit.
 */
export async function readItemLines(
  tx: Prisma.TransactionClient,
  organisationId: string,
  lines: ReadonlyArray<{ itemId: string; quantity: string; unitCode?: string }>,
): Promise<RequestedLine[]> {
  const itemIds = lines.map((line) => line.itemId);
  if (new Set(itemIds).size !== itemIds.length) {
    throw new BadRequestException('List each item once.');
  }
  const [items, units] = await Promise.all([
    tx.item.findMany({ where: { organisationId, id: { in: itemIds }, active: true } }),
    lines.some((line) => line.unitCode)
      ? tx.unitOfMeasure.findMany({ where: { organisationId, active: true } })
      : Promise.resolve([]),
  ]);
  const known = units.map((unit) => ({
    code: unit.code,
    baseUnit: unit.baseUnit,
    conversionFactor: unit.conversionFactor.toFixed(),
  }));
  return lines.map((line) => {
    const item = items.find((entry) => entry.id === line.itemId);
    if (!item) throw new BadRequestException('Choose an item that exists.');
    const quantity = parsePositiveDecimal(line.quantity, 'Enter a quantity above zero.');
    if (quantity.decimalPlaces() > 3) {
      throw new BadRequestException('Enter the quantity with up to 3 decimal places.');
    }
    const unitCode = line.unitCode?.trim() || item.baseUnit;
    const factor = unitFactor(
      unitCode,
      {
        baseUnit: item.baseUnit,
        purchaseUnit: item.purchaseUnit,
        conversionToBase: item.conversionToBase.toFixed(),
      },
      known,
    );
    if (factor === null) {
      throw new BadRequestException(`${item.name} is not measured in ${unitCode}.`);
    }
    const quantityBase = quantity.mul(factor).toDecimalPlaces(4);
    if (quantityBase.lte(0)) {
      throw new BadRequestException(`That is too little ${item.name} to record.`);
    }
    return { item, quantity, unitCode, quantityBase };
  });
}
