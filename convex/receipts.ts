import { v } from "convex/values";
import { internalQuery, mutation, query, QueryCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { requireSessionUser } from "./auth";
import {
  buildSearchText,
  computeReceiptDedupeKey,
  formatIstFromEpochMs,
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

    // Collector, Collection Type/Mode & Main DB Flag
    collectorName: v.optional(v.string()),
    collectionType: v.optional(v.string()),
    collectionMode: v.optional(v.string()),
    mainDbFlag: v.optional(v.boolean()),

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

    const collectorName = args.collectorName?.trim() || "";
    if (!collectorName) {
      throw new Error("Collector Name is required.");
    }

    const collectionMode = args.collectionMode?.trim() || "";
    if (!collectionMode) {
      throw new Error("Collection Mode is required.");
    }

    const collectionType = args.collectionType?.trim() || "";
    if (!collectionType) {
      throw new Error("Collection Type is required.");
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
    const uploadIst = formatIstFromEpochMs(now);
    const mainDbFlag = args.mainDbFlag ?? false;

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
      uploadIst.iso,
      uploadIst.display,
      uploadIst.hhmmss,
      uploadIst.timeDisplay,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDateDisplay,
      notes,
      user.username,
      user.displayName,
      collectorName,
      collectionType,
      collectionMode,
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
      uploadedByName: user.displayName,
      collectorName,
      collectionType,
      collectionMode,
      uploadDate: uploadIst.iso,
      uploadDateDisplay: uploadIst.display,
      uploadTime: uploadIst.hhmmss,
      uploadTimeDisplay: uploadIst.timeDisplay,
      mainDbFlag,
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
    collectorName: v.optional(v.string()),
    collectionType: v.optional(v.string()),
    collectionMode: v.optional(v.string()),
    mainDbFlag: v.optional(v.boolean()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    const existing = await ctx.db.get("receipts", args.receiptId);
    if (!existing) {
      throw new Error("Receipt not found.");
    }
    if (actor.role !== "admin" && existing.uploadedBy !== actor._id) {
      throw new Error("You can only edit receipts you uploaded.");
    }

    const customerName = args.customerName.trim();
    if (!customerName) {
      throw new Error("Customer / Name is required.");
    }

    const collectorName =
      args.collectorName !== undefined
        ? args.collectorName.trim()
        : existing.collectorName ?? "";
    if (!collectorName) {
      throw new Error("Collector Name is required.");
    }

    const collectionType =
      args.collectionType !== undefined
        ? args.collectionType.trim() || undefined
        : existing.collectionType;
    const collectionMode =
      args.collectionMode !== undefined
        ? args.collectionMode.trim() || undefined
        : existing.collectionMode;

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

    const uploadIst = formatIstFromEpochMs(existing.createdAt);
    const uploader = await ctx.db.get("users", existing.uploadedBy);
    const uploadedByName =
      existing.uploadedByName ??
      uploader?.displayName ??
      existing.uploadedByUsername;
    const uploadDate = existing.uploadDate ?? uploadIst.iso;
    const uploadDateDisplay = existing.uploadDateDisplay ?? uploadIst.display;
    const uploadTime = existing.uploadTime ?? uploadIst.hhmmss;
    const uploadTimeDisplay = existing.uploadTimeDisplay ?? uploadIst.timeDisplay;
    const mainDbFlag = args.mainDbFlag ?? existing.mainDbFlag ?? false;

    const searchText = buildSearchText([
      customerName,
      parsedAmount.value,
      parsedAmount.formatted,
      normalizedPrimaryDate.iso,
      normalizedPrimaryDate.display,
      normalizedTime.hhmm,
      normalizedTime.display,
      uploadDate,
      uploadDateDisplay,
      uploadTime,
      uploadTimeDisplay,
      accountNo,
      receiptNo,
      statusBadge,
      loanNo,
      utr,
      pingDateDisplay,
      notes,
      existing.uploadedByUsername,
      uploadedByName,
      collectorName,
      collectionType,
      collectionMode,
    ]);

    await ctx.db.patch("receipts", args.receiptId, {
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
      uploadedByName,
      collectorName,
      collectionType,
      collectionMode,
      uploadDate,
      uploadDateDisplay,
      uploadTime,
      uploadTimeDisplay,
      mainDbFlag,
      searchText,
      dedupeKey,
      updatedAt: Date.now(),
    });
  },
});

export const setMainDbFlag = mutation({
  args: {
    token: v.string(),
    receiptId: v.id("receipts"),
    mainDbFlag: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    const existing = await ctx.db.get("receipts", args.receiptId);
    if (!existing) {
      throw new Error("Receipt not found.");
    }
    if (actor.role !== "admin" && existing.uploadedBy !== actor._id) {
      throw new Error("You can only update receipts you uploaded.");
    }
    await ctx.db.patch("receipts", args.receiptId, {
      mainDbFlag: args.mainDbFlag,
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
    const actor = await requireSessionUser(ctx, args.token);
    const existing = await ctx.db.get("receipts", args.receiptId);
    if (!existing) {
      throw new Error("Receipt not found.");
    }
    if (actor.role !== "admin" && existing.uploadedBy !== actor._id) {
      throw new Error("You can only delete receipts you uploaded.");
    }
    await ctx.storage.delete(existing.storageId);
    await ctx.db.delete("receipts", args.receiptId);
  },
});

export const listReceipts = query({
  args: {
    token: v.string(),
    receiptType: v.optional(
      v.union(v.literal("all"), v.literal("collector"), v.literal("loan"))
    ),
    uploadedByFilter: v.optional(v.id("users")),
    searchQuery: v.optional(v.string()),
    dateField: v.optional(v.union(v.literal("upload"), v.literal("receipt"))),
    dateFrom: v.optional(v.string()),
    dateTo: v.optional(v.string()),
    timeFrom: v.optional(v.string()),
    timeTo: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);

    const typeFilter = args.receiptType ?? "all";
    const targetUserId =
      actor.role === "admin" ? args.uploadedByFilter : actor._id;

    const [rawRows, users] = await Promise.all([
      targetUserId
        ? ctx.db
            .query("receipts")
            .withIndex("by_uploadedBy_createdAt", (q) =>
              q.eq("uploadedBy", targetUserId)
            )
            .order("desc")
            .collect()
        : typeFilter === "all"
        ? ctx.db
            .query("receipts")
            .withIndex("by_createdAt")
            .order("desc")
            .collect()
        : ctx.db
            .query("receipts")
            .withIndex("by_receiptType_createdAt", (q) =>
              q.eq("receiptType", typeFilter)
            )
            .order("desc")
            .collect(),
      ctx.db.query("users").collect(),
    ]);

    const rows =
      targetUserId && typeFilter !== "all"
        ? rawRows.filter((r) => r.receiptType === typeFilter)
        : rawRows;

    const userDisplayMap = new Map<Id<"users">, string>();
    for (const u of users) {
      userDisplayMap.set(u._id, u.displayName);
    }

    const tokens = (args.searchQuery ?? "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const filterByReceipt = args.dateField === "receipt";
    const dateFrom = args.dateFrom?.trim() || "";
    const dateTo = args.dateTo?.trim() || "";
    const rawTimeFrom = args.timeFrom?.trim() || "";
    const rawTimeTo = args.timeTo?.trim() || "";
    const timeFrom = rawTimeFrom.length === 5 ? `${rawTimeFrom}:00` : rawTimeFrom;
    const timeTo = rawTimeTo.length === 5 ? `${rawTimeTo}:59` : rawTimeTo;

    const enriched = rows.map((item) => {
      const uploadIst = formatIstFromEpochMs(item.createdAt);
      const uploadedByName =
        item.uploadedByName ??
        userDisplayMap.get(item.uploadedBy) ??
        item.uploadedByUsername;
      const collectorName = item.collectorName ?? "";
      const collectionType = item.collectionType ?? "";
      const collectionMode = item.collectionMode ?? "";
      const uploadDate = item.uploadDate ?? uploadIst.iso;
      const uploadDateDisplay = item.uploadDateDisplay ?? uploadIst.display;
      const uploadTime = item.uploadTime ?? uploadIst.hhmmss;
      const uploadTimeDisplay = item.uploadTimeDisplay ?? uploadIst.timeDisplay;
      const mainDbFlag = item.mainDbFlag ?? false;

      return {
        ...item,
        uploadedByName,
        collectorName,
        collectionType,
        collectionMode,
        uploadDate,
        uploadDateDisplay,
        uploadTime,
        uploadTimeDisplay,
        mainDbFlag,
      };
    });

    const filtered = enriched.filter((item) => {
      const targetDate = filterByReceipt ? item.receiptDate : item.uploadDate;
      const targetTime = filterByReceipt
        ? `${item.receiptTime}:00`
        : item.uploadTime;

      if (dateFrom && targetDate < dateFrom) return false;
      if (dateTo && targetDate > dateTo) return false;

      if (timeFrom && timeTo) {
        if (timeFrom <= timeTo) {
          if (targetTime < timeFrom || targetTime > timeTo) {
            return false;
          }
        } else {
          // Overnight window e.g. 22:00 -> 04:00
          if (targetTime < timeFrom && targetTime > timeTo) {
            return false;
          }
        }
      } else if (timeFrom && targetTime < timeFrom) {
        return false;
      } else if (timeTo && targetTime > timeTo) {
        return false;
      }

      if (tokens.length > 0) {
        const fallbackSearch = `${item.searchText} ${item.uploadedByName.toLowerCase()} ${item.collectorName.toLowerCase()} ${item.collectionType.toLowerCase()} ${item.collectionMode.toLowerCase()} ${item.uploadDate} ${item.uploadDateDisplay} ${item.uploadTime} ${item.uploadTimeDisplay.toLowerCase()}`;
        for (const t of tokens) {
          if (!fallbackSearch.includes(t)) return false;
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

export const getUserActivitySummary = query({
  args: {
    token: v.string(),
    todayIso: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Admin access required.");
    }

    const [users, receipts] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("receipts").withIndex("by_createdAt").order("desc").collect(),
    ]);

    type Acc = {
      totalCount: number;
      collectorCount: number;
      loanCount: number;
      totalAmount: number;
      todayCount: number;
      todayAmount: number;
      mainDbYesCount: number;
      mainDbPendingCount: number;
      lastUploadAt: number | null;
      lastUploadDateDisplay: string;
      lastUploadTimeDisplay: string;
    };

    const byUser = new Map<Id<"users">, Acc>();
    for (const u of users) {
      byUser.set(u._id, {
        totalCount: 0,
        collectorCount: 0,
        loanCount: 0,
        totalAmount: 0,
        todayCount: 0,
        todayAmount: 0,
        mainDbYesCount: 0,
        mainDbPendingCount: 0,
        lastUploadAt: null,
        lastUploadDateDisplay: "",
        lastUploadTimeDisplay: "",
      });
    }

    for (const r of receipts) {
      const acc = byUser.get(r.uploadedBy);
      if (!acc) continue;
      const uploadIst = formatIstFromEpochMs(r.createdAt);
      const uploadDate = r.uploadDate ?? uploadIst.iso;
      const uploadDateDisplay = r.uploadDateDisplay ?? uploadIst.display;
      const uploadTimeDisplay = r.uploadTimeDisplay ?? uploadIst.timeDisplay;

      acc.totalCount += 1;
      acc.totalAmount += r.amount;
      if (r.receiptType === "collector") acc.collectorCount += 1;
      else acc.loanCount += 1;

      if (uploadDate === args.todayIso) {
        acc.todayCount += 1;
        acc.todayAmount += r.amount;
      }

      if (r.mainDbFlag) acc.mainDbYesCount += 1;
      else acc.mainDbPendingCount += 1;

      if (acc.lastUploadAt === null || r.createdAt > acc.lastUploadAt) {
        acc.lastUploadAt = r.createdAt;
        acc.lastUploadDateDisplay = uploadDateDisplay;
        acc.lastUploadTimeDisplay = uploadTimeDisplay;
      }
    }

    return users
      .sort((a, b) => {
        const aTime = byUser.get(a._id)?.lastUploadAt ?? 0;
        const bTime = byUser.get(b._id)?.lastUploadAt ?? 0;
        if (bTime !== aTime) return bTime - aTime;
        return a.createdAt - b.createdAt;
      })
      .map((u) => {
        const stats = byUser.get(u._id)!;
        return {
          _id: u._id,
          username: u.username,
          displayName: u.displayName,
          employeeId: u.employeeId ?? "",
          amrId: u.amrId ?? "",
          role: u.role,
          active: u.active,
          ...stats,
        };
      });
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
        await ctx.db.patch("receipts", row._id, { dedupeKey: key });
        updated++;
      }
    }
    return { total: all.length, updated };
  },
});

export const backfillUploadMetadata = mutation({
  args: {},
  handler: async (ctx) => {
    const [all, users] = await Promise.all([
      ctx.db.query("receipts").collect(),
      ctx.db.query("users").collect(),
    ]);
    const userDisplayMap = new Map<Id<"users">, string>();
    for (const u of users) {
      userDisplayMap.set(u._id, u.displayName);
    }

    let updated = 0;
    for (const row of all) {
      const uploadIst = formatIstFromEpochMs(row.createdAt);
      const uploadedByName =
        row.uploadedByName ??
        userDisplayMap.get(row.uploadedBy) ??
        row.uploadedByUsername;
      const uploadDate = row.uploadDate ?? uploadIst.iso;
      const uploadDateDisplay = row.uploadDateDisplay ?? uploadIst.display;
      const uploadTime = row.uploadTime ?? uploadIst.hhmmss;
      const uploadTimeDisplay = row.uploadTimeDisplay ?? uploadIst.timeDisplay;
      const mainDbFlag = row.mainDbFlag ?? false;

      if (
        row.uploadedByName === undefined ||
        row.uploadDate === undefined ||
        row.uploadTime === undefined ||
        row.mainDbFlag === undefined
      ) {
        const searchText = buildSearchText([
          row.customerName,
          row.amount,
          row.amountFormatted,
          row.receiptDate,
          row.receiptDateDisplay,
          row.receiptTime,
          row.receiptTimeDisplay,
          uploadDate,
          uploadDateDisplay,
          uploadTime,
          uploadTimeDisplay,
          row.accountNo,
          row.receiptNo,
          row.statusBadge,
          row.loanNo,
          row.utr,
          row.pingDateDisplay,
          row.notes,
          row.uploadedByUsername,
          uploadedByName,
          row.collectorName,
        ]);

        await ctx.db.patch("receipts", row._id, {
          uploadedByName,
          uploadDate,
          uploadDateDisplay,
          uploadTime,
          uploadTimeDisplay,
          mainDbFlag,
          searchText,
        });
        updated++;
      }
    }
    return { total: all.length, updated };
  },
});
