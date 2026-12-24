import { v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  QueryCtx,
  MutationCtx,
} from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./lib/authUtils";
import { buildSearchText, formatIstFromEpochMs } from "./lib/receiptNormalize";

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export async function requireSessionUser(
  ctx: QueryCtx | MutationCtx,
  token: string | undefined
): Promise<Doc<"users">> {
  if (!token || !token.trim()) {
    throw new Error("Authentication required. Please sign in.");
  }
  const tokenHash = await hashToken(token.trim());
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();

  if (!session || session.expiresAt < Date.now()) {
    throw new Error("Session expired. Please sign in again.");
  }

  const user = await ctx.db.get(session.userId);
  if (!user || !user.active) {
    throw new Error("Account is disabled or no longer exists.");
  }
  return user;
}

export async function resolveSessionUser(
  ctx: QueryCtx,
  token: string | undefined
): Promise<Doc<"users"> | null> {
  if (!token || !token.trim()) return null;
  const tokenHash = await hashToken(token.trim());
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();

  if (!session || session.expiresAt < Date.now()) {
    return null;
  }

  const user = await ctx.db.get(session.userId);
  if (!user || !user.active) return null;
  return user;
}

export const getBootstrapStatus = query({
  args: {},
  handler: async (ctx) => {
    const firstUser = await ctx.db.query("users").first();
    return {
      needsInitialAdmin: firstUser === null,
    };
  },
});

export const getCurrentUser = query({
  args: { token: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await resolveSessionUser(ctx, args.token);
    if (!user) return null;
    return {
      _id: user._id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
  },
});

export const bootstrapInitialAdmin = mutation({
  args: {
    username: v.string(),
    password: v.string(),
    displayName: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("users").first();
    if (existing !== null) {
      throw new Error(
        "Company accounts already exist. Please sign in with your company credentials."
      );
    }

    const username = args.username.trim().toLowerCase();
    const displayName = args.displayName.trim();
    if (username.length < 3) {
      throw new Error("Username must be at least 3 characters.");
    }
    if (args.password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    if (!displayName) {
      throw new Error("Display name is required.");
    }

    const now = Date.now();
    const passwordHash = await hashPassword(args.password);
    const userId = await ctx.db.insert("users", {
      username,
      passwordHash,
      displayName,
      role: "admin",
      active: true,
      createdAt: now,
    });

    const rawToken = generateSessionToken();
    const tokenHash = await hashToken(rawToken);
    await ctx.db.insert("sessions", {
      tokenHash,
      userId,
      expiresAt: now + SESSION_DURATION_MS,
      createdAt: now,
    });

    return {
      token: rawToken,
      user: {
        _id: userId,
        username,
        displayName,
        role: "admin" as const,
      },
    };
  },
});

export const signIn = mutation({
  args: {
    username: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const username = args.username.trim().toLowerCase();
    if (!username || !args.password) {
      throw new Error("Enter both username and password.");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();

    if (!user || !user.active) {
      throw new Error("Invalid username or password.");
    }

    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      throw new Error("Invalid username or password.");
    }

    const now = Date.now();
    const rawToken = generateSessionToken();
    const tokenHash = await hashToken(rawToken);
    await ctx.db.insert("sessions", {
      tokenHash,
      userId: user._id,
      expiresAt: now + SESSION_DURATION_MS,
      createdAt: now,
    });

    return {
      token: rawToken,
      user: {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
    };
  },
});

export const signOut = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    if (!args.token) return;
    const tokenHash = await hashToken(args.token);
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (session) {
      await ctx.db.delete(session._id);
    }
  },
});

export const listCompanyUsers = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Admin access required.");
    }
    const users = await ctx.db.query("users").collect();
    return users
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((u) => ({
        _id: u._id,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        active: u.active,
        createdAt: u.createdAt,
      }));
  },
});

export const createCompanyUser = mutation({
  args: {
    token: v.string(),
    username: v.string(),
    displayName: v.string(),
    password: v.string(),
    role: v.union(v.literal("admin"), v.literal("staff")),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can create company users.");
    }

    const username = args.username.trim().toLowerCase();
    const displayName = args.displayName.trim();
    if (username.length < 3) {
      throw new Error("Username must be at least 3 characters.");
    }
    if (args.password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    if (!displayName) {
      throw new Error("Display name is required.");
    }

    const duplicate = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    if (duplicate) {
      throw new Error(`Username "${username}" is already taken.`);
    }

    const passwordHash = await hashPassword(args.password);
    const id = await ctx.db.insert("users", {
      username,
      passwordHash,
      displayName,
      role: args.role,
      active: true,
      createdAt: Date.now(),
    });
    return id;
  },
});

export const toggleUserActive = mutation({
  args: {
    token: v.string(),
    userId: v.id("users"),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireSessionUser(ctx, args.token);
    if (actor.role !== "admin") {
      throw new Error("Only admins can update user accounts.");
    }
    if (actor._id === args.userId && !args.active) {
      throw new Error("You cannot disable your own active admin account.");
    }

    await ctx.db.patch(args.userId, { active: args.active });
    if (!args.active) {
      const sessions = await ctx.db
        .query("sessions")
        .withIndex("by_userId", (q) => q.eq("userId", args.userId))
        .collect();
      for (const s of sessions) {
        await ctx.db.delete(s._id);
      }
    }
  },
});

export const seedCompanyUser = mutation({
  args: {
    username: v.string(),
    displayName: v.string(),
    password: v.string(),
    role: v.union(v.literal("admin"), v.literal("staff")),
  },
  handler: async (ctx, args): Promise<Id<"users">> => {
    const username = args.username.trim().toLowerCase();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
    const passwordHash = await hashPassword(args.password);
    if (existing) {
      await ctx.db.patch(existing._id, {
        passwordHash,
        displayName: args.displayName.trim(),
        role: args.role,
        active: true,
      });
      return existing._id;
    }
    return await ctx.db.insert("users", {
      username,
      passwordHash,
      displayName: args.displayName.trim(),
      role: args.role,
      active: true,
      createdAt: Date.now(),
    });
  },
});

export const renameUsername = internalMutation({
  args: {
    oldUsername: v.string(),
    newUsername: v.string(),
  },
  handler: async (ctx, args) => {
    const oldUsername = args.oldUsername.trim().toLowerCase();
    const newUsername = args.newUsername.trim().toLowerCase();
    if (!oldUsername || newUsername.length < 3) {
      throw new Error("Both usernames must be valid (min 3 characters).");
    }
    if (oldUsername === newUsername) {
      return { updatedUser: false, updatedReceipts: 0 };
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", oldUsername))
      .unique();
    if (!user) {
      throw new Error(`User "${oldUsername}" not found.`);
    }

    const collision = await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", newUsername))
      .unique();
    if (collision) {
      throw new Error(`Username "${newUsername}" already exists.`);
    }

    await ctx.db.patch("users", user._id, { username: newUsername });

    const receipts = await ctx.db
      .query("receipts")
      .withIndex("by_uploadedBy_createdAt", (q) =>
        q.eq("uploadedBy", user._id)
      )
      .collect();

    let updatedReceipts = 0;
    for (const row of receipts) {
      const uploadIst = formatIstFromEpochMs(row.createdAt);
      const uploadedByName = row.uploadedByName ?? user.displayName;
      const uploadDate = row.uploadDate ?? uploadIst.iso;
      const uploadDateDisplay = row.uploadDateDisplay ?? uploadIst.display;
      const uploadTime = row.uploadTime ?? uploadIst.hhmmss;
      const uploadTimeDisplay = row.uploadTimeDisplay ?? uploadIst.timeDisplay;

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
        row.utr ? `utr:${row.utr}` : undefined,
        row.pingDateDisplay,
        row.notes,
        newUsername,
        uploadedByName,
        row.collectorName,
        row.collectionType,
        row.collectionMode,
      ]);

      await ctx.db.patch("receipts", row._id, {
        uploadedByUsername: newUsername,
        searchText,
      });
      updatedReceipts++;
    }

    return {
      updatedUser: true,
      userId: user._id,
      updatedReceipts,
    };
  },
});
