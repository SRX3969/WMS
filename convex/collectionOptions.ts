import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireSessionUser } from "./auth";

const DEFAULT_COLLECTION_TYPES = [
  "EMI COLLECTION",
  "FULL AND FINAL PAYMENT",
  "PART SETTLEMENT",
  "FORE-CLOSURE",
  "PENAL COLLECTION",
] as const;

export const listCollectionTypes = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);
    const items = await ctx.db.query("collectionTypes").collect();
    const byNormalized = new Map(
      items.map((item) => [item.normalizedName, item])
    );

    const defaultKeys = new Set<string>();
    const result: string[] = [];

    for (const defaultName of DEFAULT_COLLECTION_TYPES) {
      const key = defaultName.toLowerCase();
      defaultKeys.add(key);
      const existing = byNormalized.get(key);
      if (existing) {
        if (existing.active) {
          result.push(existing.name);
        }
      } else {
        result.push(defaultName);
      }
    }

    const customActive = items
      .filter((item) => item.active && !defaultKeys.has(item.normalizedName))
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((item) => item.name);

    return [...result, ...customActive];
  },
});

export const listCollectionTypesAdmin = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Admin access required.");
    }
    const items = await ctx.db.query("collectionTypes").collect();
    return items.sort((a, b) => a.createdAt - b.createdAt);
  },
});

export const addCollectionType = mutation({
  args: {
    token: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can add collection types.");
    }

    const name = args.name.trim().replace(/\s+/g, " ");
    if (name.length < 2) {
      throw new Error("Collection type must be at least 2 characters.");
    }

    const normalizedName = name.toLowerCase();
    const existing = await ctx.db
      .query("collectionTypes")
      .withIndex("by_normalizedName", (q) =>
        q.eq("normalizedName", normalizedName)
      )
      .first();

    if (existing) {
      if (!existing.active) {
        await ctx.db.patch("collectionTypes", existing._id, {
          name,
          active: true,
        });
        return existing._id;
      }
      throw new Error(`Collection type "${name}" already exists.`);
    }

    return await ctx.db.insert("collectionTypes", {
      name,
      normalizedName,
      active: true,
      createdAt: Date.now(),
    });
  },
});

export const toggleCollectionTypeActive = mutation({
  args: {
    token: v.string(),
    collectionTypeId: v.id("collectionTypes"),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can update collection types.");
    }
    await ctx.db.patch("collectionTypes", args.collectionTypeId, {
      active: args.active,
    });
  },
});
