import type { Actor, GoodsReceiptRecord } from '@knazawy/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { parseIsoDate } from '../common/date';
import { parseNonNegativeDecimal } from '../common/decimal';
import { nextDocumentNumber } from '../common/document-number';
import { lockPurchase } from '../common/row-lock';
import { PrismaService } from '../prisma/prisma.service';

import { discountedPrice, planReceipt } from './receipt-plan';
import { receiptInclude, toReceipt } from './receipt-record';
import type { CreateReceiptDto, ReceiptLineDto } from './receipts.dto';

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<GoodsReceiptRecord[]> {
    assertCan(actor, 'stock', 'R', 'view goods received');
    const rows = await this.prisma.goodsReceipt.findMany({
      where: { organisationId: actor.organisationId, location: { branchId: requireBranch(actor) } },
      include: receiptInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toReceipt);
  }

  async create(actor: Actor, input: CreateReceiptDto): Promise<GoodsReceiptRecord> {
    assertCan(actor, 'stock', 'C', 'receive goods');
    const receivedOn = parseIsoDate(input.receivedOn);
    const requested = input.lines.map((line) => parseLine(line, receivedOn));
    const details = new Map(requested.map((line) => [line.purchaseLineId, line]));

    const created = await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, input.purchaseId);
      const purchase = await tx.purchase.findFirst({
        where: {
          id: input.purchaseId,
          organisationId: actor.organisationId,
          branchId: requireBranch(actor),
        },
        include: { lines: { include: { item: true } } },
      });
      if (!purchase) throw new NotFoundException('That purchase was not found.');
      if (purchase.status !== 'SENT' && purchase.status !== 'PART_RECEIVED') {
        throw new BadRequestException('Send the purchase before receiving goods.');
      }
      const location = await tx.stockLocation.findFirst({
        where: {
          id: input.locationId,
          organisationId: actor.organisationId,
          branchId: requireBranch(actor),
          active: true,
        },
      });
      if (!location) throw new BadRequestException('Choose an open location.');

      const plan = planReceipt(
        purchase.lines.map((line) => ({
          id: line.id,
          quantity: line.quantity,
          receivedQuantity: line.receivedQuantity,
          conversionToBase: line.item.conversionToBase,
          unitPrice: discountedPrice(line.unitPrice, purchase.lines, purchase.discount),
        })),
        requested,
      );
      const itemsByLine = new Map(purchase.lines.map((line) => [line.id, line.itemId]));
      const number = await nextDocumentNumber(tx, actor.organisationId, 'GOODS_RECEIPT');
      const receipt = await tx.goodsReceipt.create({
        data: {
          organisationId: actor.organisationId,
          number,
          purchaseId: purchase.id,
          supplierId: purchase.supplierId,
          locationId: location.id,
          receivedOn,
          receivedAt: new Date(),
          receivedById: actor.id,
          checkedByName: input.checkedByName?.trim() || null,
          lines: {
            create: plan.lines.map((line) => {
              const itemId = itemsByLine.get(line.purchaseLineId);
              if (!itemId) throw new BadRequestException('Choose a line from this purchase.');
              const detail = details.get(line.purchaseLineId);
              return {
                purchaseLineId: line.purchaseLineId,
                itemId,
                quantity: line.quantity,
                rejectedQuantity: detail?.rejectedQuantity,
                rejectReason: detail?.rejectReason,
                batchNumber: detail?.batchNumber,
                expiresOn: detail?.expiresOn,
                quantityBase: line.quantityBase,
                unitCost: line.unitCost,
              };
            }),
          },
        },
        include: receiptInclude,
      });

      for (const line of receipt.lines) {
        const purchaseLineId = line.purchaseLineId;
        if (!purchaseLineId) throw new BadRequestException('Choose a line from this purchase.');
        const planned = plan.lines.find((entry) => entry.purchaseLineId === purchaseLineId);
        const itemId = itemsByLine.get(purchaseLineId);
        if (!planned || !itemId) {
          throw new BadRequestException('Choose a line from this purchase.');
        }
        await tx.purchaseLine.update({
          where: { id: purchaseLineId },
          data: { receivedQuantity: planned.receivedQuantity },
        });
        // Everything on this line was turned away, so nothing goes into stock.
        if (line.quantityBase.lte(0)) continue;
        const layer = await tx.stockLayer.create({
          data: {
            organisationId: actor.organisationId,
            itemId,
            locationId: location.id,
            receiptLineId: line.id,
            quantityBase: line.quantityBase,
            unitCost: line.unitCost,
            receivedOn,
            batchNumber: line.batchNumber,
            expiresOn: line.expiresOn,
          },
        });
        await tx.stockMovement.create({
          data: {
            organisationId: actor.organisationId,
            itemId: layer.itemId,
            locationId: location.id,
            layerId: layer.id,
            receiptLineId: line.id,
            type: 'RECEIPT',
            quantityBase: line.quantityBase,
            unitCost: line.unitCost,
          },
        });
      }

      await tx.purchase.update({
        where: { id: purchase.id },
        data: { status: plan.status },
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'GoodsReceipt',
        entityId: receipt.id,
        action: 'create',
        after: toReceipt(receipt),
      });
      return receipt;
    });
    return toReceipt(created);
  }
}

function parseLine(line: ReceiptLineDto, receivedOn: Date) {
  const quantity = parseNonNegativeDecimal(line.quantity, 'Enter the accepted quantity.');
  const rejectedQuantity = parseNonNegativeDecimal(
    line.rejectedQuantity ?? '0',
    'Enter the rejected quantity as zero or more.',
  );
  if (quantity.decimalPlaces() > 3 || rejectedQuantity.decimalPlaces() > 3) {
    throw new BadRequestException('A quantity has up to 3 decimals.');
  }
  if (quantity.isZero() && rejectedQuantity.isZero()) {
    throw new BadRequestException('Enter a quantity above zero.');
  }
  const rejectReason = line.rejectReason?.trim() || null;
  if (rejectedQuantity.gt(0) && !rejectReason) {
    throw new BadRequestException('Say why the goods were rejected.');
  }
  const expiresOn = line.expiresOn ? parseIsoDate(line.expiresOn) : null;
  if (expiresOn && quantity.gt(0) && expiresOn < receivedOn) {
    throw new BadRequestException('Goods already past their expiry date cannot be accepted.');
  }
  return {
    purchaseLineId: line.purchaseLineId,
    quantity,
    rejectedQuantity,
    rejectReason: rejectedQuantity.gt(0) ? rejectReason : null,
    batchNumber: line.batchNumber?.trim() || null,
    expiresOn,
  };
}
