import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireSessionUser } from "./auth";

/**
 * Lists all selectable Collector names for receipt upload & editing.
 * Combines active company users' display names with admin-managed collectors.
 */
export const listCollectorOptions = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireSessionUser(ctx, args.token);

    const [users, collectors] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("collectors").collect(),
    ]);

    const seen = new Map<string, string>();

    for (const c of collectors) {
      if (!c.active) continue;
      const trimmed = c.name.trim();
      if (!trimmed) continue;
      seen.set(trimmed.toLowerCase(), trimmed);
    }

    for (const u of users) {
      if (!u.active) continue;
      const trimmed = u.displayName.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, trimmed);
      }
    }

    return Array.from(seen.values()).sort((a, b) =>
      a.localeCompare(b, "en-IN", { sensitivity: "base" })
    );
  },
});

export const listCollectorsAdmin = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Admin access required.");
    }
    const collectors = await ctx.db.query("collectors").collect();
    return collectors.sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
  },
});

export const addCollector = mutation({
  args: {
    token: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can add collector names.");
    }

    const name = args.name.trim().replace(/\s+/g, " ");
    if (name.length < 2) {
      throw new Error("Collector name must be at least 2 characters.");
    }

    const normalizedName = name.toLowerCase();
    const existing = await ctx.db
      .query("collectors")
      .withIndex("by_normalizedName", (q) =>
        q.eq("normalizedName", normalizedName)
      )
      .first();

    if (existing) {
      if (!existing.active) {
        await ctx.db.patch("collectors", existing._id, {
          name,
          active: true,
        });
        return existing._id;
      }
      throw new Error(`Collector "${name}" is already in the list.`);
    }

    return await ctx.db.insert("collectors", {
      name,
      normalizedName,
      active: true,
      createdAt: Date.now(),
    });
  },
});

export const toggleCollectorActive = mutation({
  args: {
    token: v.string(),
    collectorId: v.id("collectors"),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can update collector names.");
    }
    await ctx.db.patch("collectors", args.collectorId, { active: args.active });
  },
});
