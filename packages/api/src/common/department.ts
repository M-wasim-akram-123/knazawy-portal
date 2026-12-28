import { DEFAULT_DEPARTMENTS, departmentName } from '@knazawy/shared';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** The department names a branch already uses, with the ones every branch starts with. */
export async function knownDepartments(
  tx: Prisma.TransactionClient,
  branchId: string,
): Promise<string[]> {
  const named = { department: { not: null } };
  const [purchases, requisitions, issues, budgets] = await Promise.all([
    tx.purchase.findMany({
      where: { branchId, ...named },
      distinct: ['department'],
      select: { department: true },
    }),
    tx.requisition.findMany({
      where: { branchId },
      distinct: ['department'],
      select: { department: true },
    }),
    tx.stockIssue.findMany({
      where: { location: { branchId }, ...named },
      distinct: ['department'],
      select: { department: true },
    }),
    tx.purchaseBudget.findMany({
      where: { branchId },
      distinct: ['department'],
      select: { department: true },
    }),
  ]);
  const names: string[] = [...DEFAULT_DEPARTMENTS];
  for (const row of [...purchases, ...requisitions, ...issues, ...budgets]) {
    if (!row.department) continue;
    const name = departmentName(row.department, names);
    if (!names.includes(name)) names.push(name);
  }
  return names.sort((left, right) => left.localeCompare(right));
}

export async function requireDepartment(
  tx: Prisma.TransactionClient,
  branchId: string,
  value: string,
): Promise<string> {
  if (!value.trim()) throw new BadRequestException('Enter the department.');
  return departmentName(value, await knownDepartments(tx, branchId));
}
