"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { db } from "@/server/db";
import { requireAdmin, requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { findVariantIdByBarcode } from "@/server/barcodeLookup";
import { businessDateOf } from "@/lib/businessDay";
import { normalizeBarcode } from "@/lib/barcode";
import { localize } from "@/lib/localizedContent";
import {
  expenseSchema,
  purchaseSchema,
  supplierPaymentSchema,
  supplierSchema,
  supplierUpdateSchema,
  type ExpenseInput,
  type PurchaseInput,
  type SupplierInput,
  type SupplierPaymentInput,
  type SupplierUpdateInput,
} from "@/lib/validators/finance";

// Error codes, translated on the pages (messages/*.json → AdminFinance).
export type FinanceErrorCode =
  | "invalid"
  | "notFound"
  | "notToday"
  | "paidTooMuch"
  | "supplierInUse"
  | "stockAlreadySold";

export type FinanceResult<T = object> =
  | ({ success: true } & T)
  | { success: false; code: FinanceErrorCode };

function revalidateFinance() {
  for (const path of [
    "/admin/suppliers",
    "/admin/purchases",
    "/admin/expenses",
    "/admin/reports",
    "/admin/day-report",
    "/admin/inventory",
  ]) {
    revalidatePath(path);
  }
}

// ── Suppliers ────────────────────────────────────────────────────────────

export async function createSupplier(input: SupplierInput): Promise<FinanceResult<{ id: string }>> {
  const admin = await requireAdmin();
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const supplier = await db.supplier.create({
    data: { name: parsed.data.name, phone: parsed.data.phone ?? null, notes: parsed.data.notes ?? null },
  });
  await logAudit({
    actorUserId: admin.id,
    action: "supplier.create",
    targetType: "Supplier",
    targetId: supplier.id,
    metadata: { name: supplier.name },
  });
  revalidateFinance();
  return { success: true, id: supplier.id };
}

export async function updateSupplier(input: SupplierUpdateInput): Promise<FinanceResult> {
  const admin = await requireAdmin();
  const parsed = supplierUpdateSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { id, name, phone, notes } = parsed.data;
  const updated = await db.supplier.updateMany({
    where: { id },
    data: { name, phone: phone ?? null, notes: notes ?? null },
  });
  if (updated.count === 0) return { success: false, code: "notFound" };
  await logAudit({
    actorUserId: admin.id,
    action: "supplier.update",
    targetType: "Supplier",
    targetId: id,
    metadata: { name },
  });
  revalidateFinance();
  return { success: true };
}

/** Only a supplier with no purchases or payments can be deleted. */
export async function deleteSupplier(supplierId: string): Promise<FinanceResult> {
  const admin = await requireAdmin();
  const supplier = await db.supplier.findUnique({
    where: { id: supplierId },
    include: { _count: { select: { purchases: true, payments: true } } },
  });
  if (!supplier) return { success: false, code: "notFound" };
  if (supplier._count.purchases + supplier._count.payments > 0) {
    return { success: false, code: "supplierInUse" };
  }
  await db.supplier.delete({ where: { id: supplierId } });
  await logAudit({
    actorUserId: admin.id,
    action: "supplier.delete",
    targetType: "Supplier",
    targetId: supplierId,
    metadata: { name: supplier.name },
  });
  revalidateFinance();
  return { success: true };
}

// ── Purchases ────────────────────────────────────────────────────────────

export type PurchaseVariantOption = {
  variantId: string;
  title: string;
  size: string;
  color: string;
  sku: string;
  stock: number;
  costCents: number | null;
};

/**
 * Items to add to a purchase: an exact barcode (main or extra) first,
 * otherwise a name/SKU/brand search.
 */
export async function searchVariantsForPurchase(query: string): Promise<PurchaseVariantOption[]> {
  await requireAdmin();
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return [];
  const locale = await getLocale();

  const barcodeVariantId = await findVariantIdByBarcode(normalizeBarcode(q));
  const variants = await db.productVariant.findMany({
    where: barcodeVariantId
      ? { id: barcodeVariantId }
      : {
          OR: [
            { sku: { contains: q, mode: "insensitive" } },
            { product: { title: { contains: q, mode: "insensitive" } } },
            { product: { titleAr: { contains: q, mode: "insensitive" } } },
            { product: { brand: { name: { contains: q, mode: "insensitive" } } } },
          ],
        },
    include: { product: { select: { title: true, titleAr: true } } },
    orderBy: [{ product: { title: "asc" } }, { color: "asc" }, { size: "asc" }],
    take: 30,
  });
  return variants.map((v) => ({
    variantId: v.id,
    title: localize(v.product.title, v.product.titleAr, locale),
    size: v.size,
    color: v.color,
    sku: v.sku,
    stock: v.inventoryQuantity,
    costCents: v.costCents,
  }));
}

/**
 * Records goods bought from a supplier: every line is added to stock and
 * its cost becomes the price just paid; whatever isn't paid now is owed
 * to the supplier. Each stock change is a normal "inventory.adjust" audit
 * entry with the reason "Purchase".
 */
export async function createPurchase(input: PurchaseInput): Promise<FinanceResult<{ id: string }>> {
  const admin = await requireAdmin();
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { supplierId, purchaseDate, lines, paidCents, paidMethod, note } = parsed.data;

  const totalCents = lines.reduce((sum, l) => sum + l.quantity * l.unitCostCents, 0);
  if (paidCents > totalCents) return { success: false, code: "paidTooMuch" };

  const result = await db.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
    const variants = await tx.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) } },
      include: { product: { select: { title: true } } },
    });
    if (!supplier || variants.length !== lines.length) return null;
    const byId = new Map(variants.map((v) => [v.id, v]));

    const purchase = await tx.purchase.create({
      data: {
        supplierId,
        purchaseDate,
        totalCents,
        paidCents,
        paidMethod: paidCents > 0 ? (paidMethod ?? null) : null,
        note: note ?? null,
        createdByUserId: admin.id,
        items: {
          create: lines.map((line) => {
            const v = byId.get(line.variantId)!;
            return {
              variantId: v.id,
              titleSnapshot: `${v.product.title} — ${v.size} / ${v.color}`,
              quantity: line.quantity,
              unitCostCents: line.unitCostCents,
            };
          }),
        },
      },
    });

    for (const line of lines) {
      const updated = await tx.productVariant.update({
        where: { id: line.variantId },
        data: { inventoryQuantity: { increment: line.quantity }, costCents: line.unitCostCents },
        select: { inventoryQuantity: true },
      });
      await logAudit(
        {
          actorUserId: admin.id,
          action: "inventory.adjust",
          targetType: "ProductVariant",
          targetId: line.variantId,
          metadata: {
            delta: line.quantity,
            reason: "Purchase",
            purchaseId: purchase.id,
            previousQuantity: updated.inventoryQuantity - line.quantity,
            newQuantity: updated.inventoryQuantity,
          },
        },
        tx
      );
    }
    await logAudit(
      {
        actorUserId: admin.id,
        action: "purchase.create",
        targetType: "Purchase",
        targetId: purchase.id,
        metadata: { supplierId, purchaseDate, totalCents, paidCents, lines: lines.length },
      },
      tx
    );
    return purchase.id;
  });

  if (!result) return { success: false, code: "notFound" };
  revalidateFinance();
  return { success: true, id: result };
}

/**
 * Undoes a purchase recorded by mistake: takes its units back out of stock
 * (refused if some have already been sold) and removes it from what's owed.
 * Variant costs are left as they are.
 */
export async function deletePurchase(purchaseId: string): Promise<FinanceResult> {
  const admin = await requireAdmin();
  try {
    const found = await db.$transaction(async (tx) => {
      const purchase = await tx.purchase.findUnique({ where: { id: purchaseId }, include: { items: true } });
      if (!purchase) return false;
      for (const item of purchase.items) {
        if (!item.variantId) continue;
        const taken = await tx.productVariant.updateMany({
          where: { id: item.variantId, inventoryQuantity: { gte: item.quantity } },
          data: { inventoryQuantity: { decrement: item.quantity } },
        });
        if (taken.count === 0) {
          const exists = await tx.productVariant.count({ where: { id: item.variantId } });
          if (exists) throw new StockSoldError();
          continue;
        }
        await logAudit(
          {
            actorUserId: admin.id,
            action: "inventory.adjust",
            targetType: "ProductVariant",
            targetId: item.variantId,
            metadata: { delta: -item.quantity, reason: "Purchase deleted", purchaseId },
          },
          tx
        );
      }
      await tx.purchase.delete({ where: { id: purchaseId } });
      await logAudit(
        {
          actorUserId: admin.id,
          action: "purchase.delete",
          targetType: "Purchase",
          targetId: purchaseId,
          metadata: {
            supplierId: purchase.supplierId,
            purchaseDate: purchase.purchaseDate,
            totalCents: purchase.totalCents,
            paidCents: purchase.paidCents,
          },
        },
        tx
      );
      return true;
    });
    if (!found) return { success: false, code: "notFound" };
  } catch (error) {
    if (error instanceof StockSoldError) return { success: false, code: "stockAlreadySold" };
    throw error;
  }
  revalidateFinance();
  return { success: true };
}

class StockSoldError extends Error {}

// ── Supplier payments ───────────────────────────────────────────────────

export async function recordSupplierPayment(input: SupplierPaymentInput): Promise<FinanceResult> {
  const admin = await requireAdmin();
  const parsed = supplierPaymentSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const supplier = await db.supplier.findUnique({ where: { id: parsed.data.supplierId }, select: { id: true } });
  if (!supplier) return { success: false, code: "notFound" };
  const payment = await db.supplierPayment.create({
    data: {
      supplierId: parsed.data.supplierId,
      amountCents: parsed.data.amountCents,
      method: parsed.data.method,
      paidDate: parsed.data.paidDate,
      note: parsed.data.note ?? null,
      createdByUserId: admin.id,
    },
  });
  await logAudit({
    actorUserId: admin.id,
    action: "supplier_payment.create",
    targetType: "SupplierPayment",
    targetId: payment.id,
    metadata: { supplierId: payment.supplierId, amountCents: payment.amountCents, method: payment.method },
  });
  revalidateFinance();
  return { success: true };
}

export async function deleteSupplierPayment(paymentId: string): Promise<FinanceResult> {
  const admin = await requireAdmin();
  const payment = await db.supplierPayment.findUnique({ where: { id: paymentId } });
  if (!payment) return { success: false, code: "notFound" };
  await db.supplierPayment.delete({ where: { id: paymentId } });
  await logAudit({
    actorUserId: admin.id,
    action: "supplier_payment.delete",
    targetType: "SupplierPayment",
    targetId: paymentId,
    metadata: { supplierId: payment.supplierId, amountCents: payment.amountCents, paidDate: payment.paidDate },
  });
  revalidateFinance();
  return { success: true };
}

// ── Expenses ────────────────────────────────────────────────────────────

/** Staff can record today's expenses; admins any day. */
export async function createExpense(input: ExpenseInput): Promise<FinanceResult> {
  const user = await requireStaff();
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  if (user.role !== "admin" && parsed.data.expenseDate !== businessDateOf(new Date())) {
    return { success: false, code: "notToday" };
  }
  const expense = await db.expense.create({
    data: {
      category: parsed.data.category,
      amountCents: parsed.data.amountCents,
      method: parsed.data.method,
      expenseDate: parsed.data.expenseDate,
      note: parsed.data.note ?? null,
      createdByUserId: user.id,
    },
  });
  await logAudit({
    actorUserId: user.id,
    action: "expense.create",
    targetType: "Expense",
    targetId: expense.id,
    metadata: {
      category: expense.category,
      amountCents: expense.amountCents,
      method: expense.method,
      expenseDate: expense.expenseDate,
    },
  });
  revalidateFinance();
  return { success: true };
}

export async function deleteExpense(expenseId: string): Promise<FinanceResult> {
  const admin = await requireAdmin();
  const expense = await db.expense.findUnique({ where: { id: expenseId } });
  if (!expense) return { success: false, code: "notFound" };
  await db.expense.delete({ where: { id: expenseId } });
  await logAudit({
    actorUserId: admin.id,
    action: "expense.delete",
    targetType: "Expense",
    targetId: expenseId,
    metadata: { category: expense.category, amountCents: expense.amountCents, expenseDate: expense.expenseDate },
  });
  revalidateFinance();
  return { success: true };
}
