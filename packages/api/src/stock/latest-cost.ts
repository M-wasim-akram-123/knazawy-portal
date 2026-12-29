import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** The newest known cost of an item: in this location, then anywhere, then from a receipt. */
export async function latestUnitCost(
  tx: Prisma.TransactionClient,
  organisationId: string,
  locationId: string,
  line: { itemId: string; item: { name: string } },
): Promise<Prisma.Decimal> {
  const here = await tx.stockLayer.findFirst({
    where: { organisationId, itemId: line.itemId, locationId },
    orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }],
  });
  if (here) return here.unitCost;
  const anywhere = await tx.stockLayer.findFirst({
    where: { organisationId, itemId: line.itemId },
    orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }],
  });
  if (anywhere) return anywhere.unitCost;
  const received = await tx.goodsReceiptLine.findFirst({
    where: { itemId: line.itemId, receipt: { organisationId } },
    orderBy: { receipt: { receivedOn: 'desc' } },
  });
  if (received) return received.unitCost;
  throw new BadRequestException(
    `${line.item.name} has no cost yet. Receive it before you count extra in.`,
  );
}
