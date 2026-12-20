import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    username: v.string(),
    passwordHash: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("admin"), v.literal("staff")),
    active: v.boolean(),
    createdAt: v.number(),
  }).index("by_username", ["username"]),

  sessions: defineTable({
    tokenHash: v.string(),
    userId: v.id("users"),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_userId", ["userId"]),

  receipts: defineTable({
    receiptType: v.union(v.literal("collector"), v.literal("loan")),

    // Common normalized fields for unified PhonePe-style history & filtering
    customerName: v.string(),
    amount: v.number(),
    amountFormatted: v.string(),
    receiptDate: v.string(), // Canonical YYYY-MM-DD
    receiptDateDisplay: v.string(), // e.g. "19/12/26"
    receiptTime: v.string(), // Canonical HH:mm (24h)
    receiptTimeDisplay: v.string(), // e.g. "07:00 PM"
    timestampMs: v.number(), // Canonical sort timestamp

    // Collector receipt fields (no Loan No)
    accountNo: v.optional(v.string()),
    receiptNo: v.optional(v.string()),
    statusBadge: v.optional(v.string()),

    // Loan / Bill receipt fields
    loanNo: v.optional(v.string()),
    utr: v.optional(v.string()),
    pingDate: v.optional(v.string()), // Canonical YYYY-MM-DD
    pingDateDisplay: v.optional(v.string()),

    // Image & audit metadata
    storageId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    extractionSource: v.union(v.literal("gemini"), v.literal("manual")),
    extractionConfidence: v.optional(
      v.union(v.literal("high"), v.literal("medium"), v.literal("low"))
    ),
    notes: v.optional(v.string()),
    uploadedBy: v.id("users"),
    uploadedByUsername: v.string(),
    searchText: v.string(),
    dedupeKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_timestampMs", ["timestampMs"])
    .index("by_receiptType_timestampMs", ["receiptType", "timestampMs"])
    .index("by_receiptDate", ["receiptDate"])
    .index("by_createdAt", ["createdAt"])
    .index("by_dedupeKey", ["dedupeKey"])
    .searchIndex("search_receipts", {
      searchField: "searchText",
      filterFields: ["receiptType"],
    }),
});
