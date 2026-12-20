import { v } from "convex/values";
import { internalQuery, mutation, query, QueryCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { requireSessionUser } from "./auth";
import {
  buildSearchText,
  computeReceiptDedupeKey,
  normalizeDate,
  normalizeTime,
  parseAmount,
  toIstTimestampMs,
} from "./lib/receiptNormalize";

async function findDuplicateReceipt(
  ctx: QueryCtx,
  dedupeKey: string,
  timestampMs: number,
  excludeReceiptId?: Id<"receipts">
) {
  const byKey = await ctx.db
    .query("receipts")
    .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
    .collect();

  for (const row of byKey) {
    if (row._id !== excludeReceiptId) {
      return row;
    }
  }

  // Fallback for legacy receipts inserted before dedupeKey existed
  const sameMinute = await ctx.db
    .query("receipts")
    .withIndex("by_timestampMs", (q) => q.eq("timestampMs", timestampMs))
    .collect();

  for (const row of sameMinute) {
    if (row._id === excludeReceiptId) continue;
    const rowKey =
      row.dedupeKey ??
      computeReceiptDedupeKey({
        receiptType: row.receiptType,
        customerName: row.customerName,
        amount: row.amount,
        receiptDate: row.receiptDate,
        receiptTime: row.receiptTime,
        accountNo: row.accountNo,
        receiptNo: row.receiptNo,
        loanNo: row.loanNo,
        utr: row.utr,
      });
    if (rowKey === dedupeKey) {
      return row;
    }
  }

  return null;
}

export const verifyTokenInternal = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireSessionUser(ctx, args.token);
    return {
      _id: user._id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
  },
});

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);
    return await ctx.storage.generateUploadUrl();
  },
});

export const createReceipt = mutation({
  args: {
    token: v.string(),
    receiptType: v.union(v.literal("collector"), v.literal("loan")),
    customerName: v.string(),
    amount: v.string(),
    date: v.string(),
    time: v.string(),

    // Collector fields
    accountNo: v.optional(v.string()),
    receiptNo: v.optional(v.string()),
    statusBadge: v.optional(v.string()),

    // Loan fields
    loanNo: v.optional(v.string()),
    utr: v.optional(v.string()),
    pingDate: v.optional(v.string()),

    // File & OCR metadata
    storageId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    extractionSource: v.union(v.literal("gemini"), v.literal("manual")),
    extractionConfidence: v.optional(
      v.union(v.literal("high"), v.literal("medium"), v.literal("low"))
    ),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireSessionUser(ctx, args.token);

    const customerName = args.customerName.trim();
    if (!customerName) {
      throw new Error("Customer / Name is required.");
    }

    const parsedAmount = parseAmount(args.amount);
    const normalizedTime = normalizeTime(args.time);

    let normalizedPrimaryDate: { iso: string; display: string };
    let pingDateIso: string | undefined;
    let pingDateDisplay: string | undefined;

    if (args.receiptType === "collector") {
      if (!args.accountNo?.trim()) {
        throw new Error("Account No is required for Collector receipts.");
      }
      if (!args.receiptNo?.trim()) {
        throw new Error("Receipt No is required for Collector receipts.");
      }
      normalizedPrimaryDate = normalizeDate(args.date);
    } else {
      if (!args.loanNo?.trim()) {
        throw new Error("Loan No is required for Loan / UTR receipts.");
      }
      if (!args.utr?.trim()) {
        throw new Error("UTR is required for Loan / UTR receipts.");
      }
      const pingRaw = args.pingDate?.trim() || args.date.trim();
      normalizedPrimaryDate = normalizeDate(pingRaw);
      pingDateIso = normalizedPrimaryDate.iso;
      pingDateDisplay = normalizedPrimaryDate.display;
    }

    const timestampMs = toIstTimestampMs(
      normalizedPrimaryDate.iso,
      normalizedTime.hhmm
    );
    const now = Date.now();

    const accountNo = args.accountNo?.trim() || undefined;
    const receiptNo = args.receiptNo?.trim() || undefined;
    const statusBadge = args.statusBadge?.trim() || undefined;
    const loanNo = args.loanNo?.trim() || undefined;
    const utr = args.utr?.trim() || undefined;
    const notes = args.notes?.trim() || undefined;

    const dedupeKey = computeReceiptDedupeKey({
      receiptType: args.receiptType,
      customerName,
      amount: parsedAmount.value,
      receiptDate: normalizedPrimaryDate.iso,
      receiptTime: normalizedTime.hhmm,
      accountNo,
      receiptNo,
      loanNo,
      utr,
    });

    const duplicate = await findDuplicateReceipt(ctx, dedupeKey, timestampMs);
    if (duplicate) {
      throw new Error(
        `Duplicate entry blocked: a ${
          duplicate.receiptType === "collector" ? "Collector" : "Loan / UTR"
        } receipt for ${duplicate.customerName} (₹${
          duplicate.amountFormatted
        }, ${duplicate.receiptDateDisplay}, ${
          duplicate.receiptTimeDisplay
        }) already exists in the ledger.`
      );
    }

    const searchText = buildSearchText([
      customerName,
      parsedAmount.value,
      parsedAmount.formatted,
      normalizedPrimaryDate.iso,
      normalizedPrimaryDate.display,
      normalizedTime.hhmm,
      normalizedTime.display,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDateDisplay,
      notes,
      user.username,
    ]);

    const id = await ctx.db.insert("receipts", {
      receiptType: args.receiptType,
      customerName,
      amount: parsedAmount.value,
      amountFormatted: parsedAmount.formatted,
      receiptDate: normalizedPrimaryDate.iso,
      receiptDateDisplay: normalizedPrimaryDate.display,
      receiptTime: normalizedTime.hhmm,
      receiptTimeDisplay: normalizedTime.display,
      timestampMs,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDate: pingDateIso,
      pingDateDisplay,
      storageId: args.storageId,
      fileName: args.fileName,
      mimeType: args.mimeType,
      extractionSource: args.extractionSource,
      extractionConfidence: args.extractionConfidence,
      notes,
      uploadedBy: user._id,
      uploadedByUsername: user.username,
      searchText,
      dedupeKey,
      createdAt: now,
      updatedAt: now,
    });

    return id;
  },
});

export const updateReceipt = mutation({
  args: {
    token: v.string(),
    receiptId: v.id("receipts"),
    receiptType: v.union(v.literal("collector"), v.literal("loan")),
    customerName: v.string(),
    amount: v.string(),
    date: v.string(),
    time: v.string(),
    accountNo: v.optional(v.string()),
    receiptNo: v.optional(v.string()),
    statusBadge: v.optional(v.string()),
    loanNo: v.optional(v.string()),
    utr: v.optional(v.string()),
    pingDate: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);
    const existing = await ctx.db.get(args.receiptId);
    if (!existing) {
      throw new Error("Receipt not found.");
    }

    const customerName = args.customerName.trim();
    if (!customerName) {
      throw new Error("Customer / Name is required.");
    }

    const parsedAmount = parseAmount(args.amount);
    const normalizedTime = normalizeTime(args.time);

    let normalizedPrimaryDate: { iso: string; display: string };
    let pingDateIso: string | undefined;
    let pingDateDisplay: string | undefined;

    if (args.receiptType === "collector") {
      if (!args.accountNo?.trim()) {
        throw new Error("Account No is required for Collector receipts.");
      }
      if (!args.receiptNo?.trim()) {
        throw new Error("Receipt No is required for Collector receipts.");
      }
      normalizedPrimaryDate = normalizeDate(args.date);
    } else {
      if (!args.loanNo?.trim()) {
        throw new Error("Loan No is required for Loan / UTR receipts.");
      }
      if (!args.utr?.trim()) {
        throw new Error("UTR is required for Loan / UTR receipts.");
      }
      const pingRaw = args.pingDate?.trim() || args.date.trim();
      normalizedPrimaryDate = normalizeDate(pingRaw);
      pingDateIso = normalizedPrimaryDate.iso;
      pingDateDisplay = normalizedPrimaryDate.display;
    }

    const accountNo =
      args.receiptType === "collector" ? args.accountNo?.trim() || undefined : undefined;
    const receiptNo =
      args.receiptType === "collector" ? args.receiptNo?.trim() || undefined : undefined;
    const statusBadge =
      args.receiptType === "collector" ? args.statusBadge?.trim() || undefined : undefined;
    const loanNo =
      args.receiptType === "loan" ? args.loanNo?.trim() || undefined : undefined;
    const utr =
      args.receiptType === "loan" ? args.utr?.trim() || undefined : undefined;
    const notes = args.notes?.trim() || undefined;

    const timestampMs = toIstTimestampMs(
      normalizedPrimaryDate.iso,
      normalizedTime.hhmm
    );

    const dedupeKey = computeReceiptDedupeKey({
      receiptType: args.receiptType,
      customerName,
      amount: parsedAmount.value,
      receiptDate: normalizedPrimaryDate.iso,
      receiptTime: normalizedTime.hhmm,
      accountNo,
      receiptNo,
      loanNo,
      utr,
    });

    const duplicate = await findDuplicateReceipt(
      ctx,
      dedupeKey,
      timestampMs,
      args.receiptId
    );
    if (duplicate) {
      throw new Error(
        `Duplicate entry blocked: another receipt for ${duplicate.customerName} (₹${duplicate.amountFormatted}, ${duplicate.receiptDateDisplay}, ${duplicate.receiptTimeDisplay}) already has identical details.`
      );
    }

    const searchText = buildSearchText([
      customerName,
      parsedAmount.value,
      parsedAmount.formatted,
      normalizedPrimaryDate.iso,
      normalizedPrimaryDate.display,
      normalizedTime.hhmm,
      normalizedTime.display,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDateDisplay,
      notes,
      existing.uploadedByUsername,
    ]);

    await ctx.db.patch(args.receiptId, {
      receiptType: args.receiptType,
      customerName,
      amount: parsedAmount.value,
      amountFormatted: parsedAmount.formatted,
      receiptDate: normalizedPrimaryDate.iso,
      receiptDateDisplay: normalizedPrimaryDate.display,
      receiptTime: normalizedTime.hhmm,
      receiptTimeDisplay: normalizedTime.display,
      timestampMs,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDate: pingDateIso,
      pingDateDisplay,
      notes,
      searchText,
      dedupeKey,
      updatedAt: Date.now(),
    });
  },
});

export const deleteReceipt = mutation({
  args: {
    token: v.string(),
    receiptId: v.id("receipts"),
  },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);
    const existing = await ctx.db.get(args.receiptId);
    if (!existing) {
      throw new Error("Receipt not found.");
    }
    await ctx.storage.delete(existing.storageId);
    await ctx.db.delete(args.receiptId);
  },
});

export const listReceipts = query({
  args: {
    token: v.string(),
    receiptType: v.optional(
      v.union(v.literal("all"), v.literal("collector"), v.literal("loan"))
    ),
    searchQuery: v.optional(v.string()),
    dateFrom: v.optional(v.string()),
    dateTo: v.optional(v.string()),
    timeFrom: v.optional(v.string()),
    timeTo: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);

    const typeFilter = args.receiptType ?? "all";
    const rows =
      typeFilter === "all"
        ? await ctx.db
            .query("receipts")
            .withIndex("by_timestampMs")
            .order("desc")
            .collect()
        : await ctx.db
            .query("receipts")
            .withIndex("by_receiptType_timestampMs", (q) =>
              q.eq("receiptType", typeFilter)
            )
            .order("desc")
            .collect();

    const tokens = (args.searchQuery ?? "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const dateFrom = args.dateFrom?.trim() || "";
    const dateTo = args.dateTo?.trim() || "";
    const timeFrom = args.timeFrom?.trim() || "";
    const timeTo = args.timeTo?.trim() || "";

    const filtered = rows.filter((item) => {
      if (dateFrom && item.receiptDate < dateFrom) return false;
      if (dateTo && item.receiptDate > dateTo) return false;

      if (timeFrom && timeTo) {
        if (timeFrom <= timeTo) {
          if (item.receiptTime < timeFrom || item.receiptTime > timeTo) {
            return false;
          }
        } else {
          // Overnight window e.g. 22:00 -> 04:00
          if (item.receiptTime < timeFrom && item.receiptTime > timeTo) {
            return false;
          }
        }
      } else if (timeFrom && item.receiptTime < timeFrom) {
        return false;
      } else if (timeTo && item.receiptTime > timeTo) {
        return false;
      }

      if (tokens.length > 0) {
        for (const t of tokens) {
          if (!item.searchText.includes(t)) return false;
        }
      }
      return true;
    });

    const items = await Promise.all(
      filtered.map(async (item) => ({
        ...item,
        imageUrl: await ctx.storage.getUrl(item.storageId),
      }))
    );

    let totalAmount = 0;
    let collectorCount = 0;
    let loanCount = 0;
    for (const item of items) {
      totalAmount += item.amount;
      if (item.receiptType === "collector") collectorCount++;
      else loanCount++;
    }

    return {
      items,
      summary: {
        totalCount: items.length,
        totalAmount,
        collectorCount,
        loanCount,
      },
    };
  },
});

export const checkDuplicateReceipt = query({
  args: {
    token: v.string(),
    receiptType: v.union(v.literal("collector"), v.literal("loan")),
    customerName: v.string(),
    amount: v.string(),
    date: v.string(),
    time: v.string(),
    accountNo: v.optional(v.string()),
    receiptNo: v.optional(v.string()),
    loanNo: v.optional(v.string()),
    utr: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);

    const customerName = args.customerName.trim();
    if (!customerName || !args.amount.trim() || !args.date.trim() || !args.time.trim()) {
      return { isDuplicate: false as const };
    }

    if (args.receiptType === "collector") {
      if (!args.accountNo?.trim() || !args.receiptNo?.trim()) {
        return { isDuplicate: false as const };
      }
    } else {
      if (!args.loanNo?.trim() || !args.utr?.trim()) {
        return { isDuplicate: false as const };
      }
    }

    try {
      const parsedAmount = parseAmount(args.amount);
      const normalizedDate = normalizeDate(args.date);
      const normalizedTime = normalizeTime(args.time);
      const timestampMs = toIstTimestampMs(
        normalizedDate.iso,
        normalizedTime.hhmm
      );

      const dedupeKey = computeReceiptDedupeKey({
        receiptType: args.receiptType,
        customerName,
        amount: parsedAmount.value,
        receiptDate: normalizedDate.iso,
        receiptTime: normalizedTime.hhmm,
        accountNo: args.accountNo,
        receiptNo: args.receiptNo,
        loanNo: args.loanNo,
        utr: args.utr,
      });

      const match = await findDuplicateReceipt(ctx, dedupeKey, timestampMs);
      if (!match) return { isDuplicate: false as const };

      return {
        isDuplicate: true as const,
        existingId: match._id,
        summary: `${match.customerName} — ₹${match.amountFormatted} (${match.receiptDateDisplay}, ${match.receiptTimeDisplay})`,
      };
    } catch {
      return { isDuplicate: false as const };
    }
  },
});

export const discardUploadedFile = mutation({
  args: {
    token: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);
    const inUse = await ctx.db
      .query("receipts")
      .filter((q) => q.eq(q.field("storageId"), args.storageId))
      .first();
    if (!inUse) {
      await ctx.storage.delete(args.storageId);
    }
  },
});

export const backfillDedupeKeys = mutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("receipts").collect();
    let updated = 0;
    for (const row of all) {
      if (!row.dedupeKey) {
        const key = computeReceiptDedupeKey({
          receiptType: row.receiptType,
          customerName: row.customerName,
          amount: row.amount,
          receiptDate: row.receiptDate,
          receiptTime: row.receiptTime,
          accountNo: row.accountNo,
          receiptNo: row.receiptNo,
          loanNo: row.loanNo,
          utr: row.utr,
        });
        await ctx.db.patch(row._id, { dedupeKey: key });
        updated++;
      }
    }
    return { total: all.length, updated };
  },
});
