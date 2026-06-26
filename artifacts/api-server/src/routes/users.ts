import { Router, type IRouter } from "express";
import { db, usersTable, followsTable, postsTable, savedPostsTable, postLikesTable } from "@workspace/db";
import { eq, and, sql, ne, notInArray, inArray } from "drizzle-orm";
import { requireAuth, optionalAuth, type AuthRequest } from "../lib/auth";
import { UpdateMyProfileBody, UploadAvatarBody } from "@workspace/api-zod";
import { uploadBase64 } from "../lib/cloudinary";
import { notificationsTable } from "@workspace/db";

const router: IRouter = Router();

async function buildUserSummary(user: typeof usersTable.$inferSelect, meId?: number) {
  let isFollowing = false;
  if (meId) {
    const [follow] = await db.select().from(followsTable)
      .where(and(eq(followsTable.followerId, meId), eq(followsTable.followingId, user.id))).limit(1);
    isFollowing = !!follow;
  }
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl ?? null,
    isFollowing,
  };
}

async function buildUserProfile(user: typeof usersTable.$inferSelect, meId?: number) {
  const [postsCount] = await db.select({ count: sql<number>`count(*)::int` }).from(postsTable).where(eq(postsTable.authorId, user.id));
  const [followersCount] = await db.select({ count: sql<number>`count(*)::int` }).from(followsTable).where(eq(followsTable.followingId, user.id));
  const [followingCount] = await db.select({ count: sql<number>`count(*)::int` }).from(followsTable).where(eq(followsTable.followerId, user.id));

  let isFollowing = false;
  if (meId && meId !== user.id) {
    const [follow] = await db.select().from(followsTable)
      .where(and(eq(followsTable.followerId, meId), eq(followsTable.followingId, user.id))).limit(1);
    isFollowing = !!follow;
  }

  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    bio: user.bio ?? null,
    avatarUrl: user.avatarUrl ?? null,
    postsCount: postsCount?.count ?? 0,
    followersCount: followersCount?.count ?? 0,
    followingCount: followingCount?.count ?? 0,
    isFollowing,
    isMe: meId === user.id,
    createdAt: user.createdAt.toISOString(),
  };
}

// GET /auth/me
router.get("/auth/me", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(await buildUserProfile(user, req.userId));
});

// GET /users/suggestions
router.get("/users/suggestions", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const followingRows = await db.select({ id: followsTable.followingId }).from(followsTable).where(eq(followsTable.followerId, req.userId!));
  const followingIds = followingRows.map(r => r.id);

  const excludeIds = [req.userId!, ...followingIds];
  const suggestions = await db.select().from(usersTable)
    .where(notInArray(usersTable.id, excludeIds))
    .limit(10);

  const result = await Promise.all(suggestions.map(u => buildUserSummary(u, req.userId)));
  res.json(result);
});

// GET /users/me/saved
router.get("/users/me/saved", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const saved = await db.select({ postId: savedPostsTable.postId }).from(savedPostsTable).where(eq(savedPostsTable.userId, req.userId!));
  const postIds = saved.map(s => s.postId);
  if (!postIds.length) { res.json([]); return; }

  const posts = await db.select().from(postsTable).where(inArray(postsTable.id, postIds)).orderBy(sql`${postsTable.createdAt} DESC`);
  const result = await Promise.all(posts.map(async (post) => {
    const [author] = await db.select().from(usersTable).where(eq(usersTable.id, post.authorId)).limit(1);
    const [likes] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, post.id));
    const isLiked = req.userId ? !!(await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, post.id), eq(postLikesTable.userId, req.userId!))).limit(1))[0] : false;
    const isSaved = true;
    return {
      id: post.id, caption: post.caption ?? null, mediaUrl: post.mediaUrl, mediaType: post.mediaType,
      likesCount: likes?.count ?? 0, commentsCount: 0, isLiked, isSaved,
      author: await buildUserSummary(author, req.userId),
      createdAt: post.createdAt.toISOString(),
    };
  }));
  res.json(result);
});

// PATCH /users/me/profile
router.patch("/users/me/profile", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = UpdateMyProfileBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updates: Partial<typeof usersTable.$inferSelect> = {};
  if (parsed.data.fullName) updates.fullName = parsed.data.fullName;
  if (parsed.data.bio !== undefined) updates.bio = parsed.data.bio;
  if (parsed.data.username) updates.username = parsed.data.username;

  const [user] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json(await buildUserProfile(user, req.userId));
});

// POST /users/me/avatar
router.post("/users/me/avatar", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = UploadAvatarBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  try {
    const { url, publicId, resourceType } = await uploadBase64(parsed.data.data, parsed.data.mimeType, "pixlr/avatars");
    await db.update(usersTable).set({ avatarUrl: url }).where(eq(usersTable.id, req.userId!));
    res.json({ url, publicId, resourceType });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    req.log.error({ err }, msg);
    res.status(500).json({ error: msg });
  }
});

// GET /users/:username
router.get("/users/:username", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json(await buildUserProfile(user, req.userId));
});

// GET /users/:username/posts
router.get("/users/:username/posts", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const page = parseInt(String(req.query.page ?? "1"), 10);
  const limit = parseInt(String(req.query.limit ?? "12"), 10);
  const offset = (page - 1) * limit;

  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const posts = await db.select().from(postsTable).where(eq(postsTable.authorId, user.id))
    .orderBy(sql`${postsTable.createdAt} DESC`).limit(limit).offset(offset);
  const [total] = await db.select({ count: sql<number>`count(*)::int` }).from(postsTable).where(eq(postsTable.authorId, user.id));

  const result = await Promise.all(posts.map(async (post) => {
    const [likes] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, post.id));
    const isLiked = req.userId ? !!(await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, post.id), eq(postLikesTable.userId, req.userId!))).limit(1))[0] : false;
    const isSaved = req.userId ? !!(await db.select().from(savedPostsTable).where(and(eq(savedPostsTable.postId, post.id), eq(savedPostsTable.userId, req.userId!))).limit(1))[0] : false;
    return {
      id: post.id, caption: post.caption ?? null, mediaUrl: post.mediaUrl, mediaType: post.mediaType,
      likesCount: likes?.count ?? 0, commentsCount: 0, isLiked, isSaved,
      author: await buildUserSummary(user, req.userId),
      createdAt: post.createdAt.toISOString(),
    };
  }));

  res.json({ posts: result, hasMore: offset + limit < (total?.count ?? 0), total: total?.count ?? 0 });
});

// POST /users/:username/follow
router.post("/users/:username/follow", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const [target] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.id === req.userId) { res.status(400).json({ error: "Cannot follow yourself" }); return; }

  const existing = await db.select().from(followsTable).where(and(eq(followsTable.followerId, req.userId!), eq(followsTable.followingId, target.id))).limit(1);
  if (!existing.length) {
    await db.insert(followsTable).values({ followerId: req.userId!, followingId: target.id });
    await db.insert(notificationsTable).values({ userId: target.id, actorId: req.userId!, type: "follow" });
  }

  const [count] = await db.select({ count: sql<number>`count(*)::int` }).from(followsTable).where(eq(followsTable.followingId, target.id));
  res.json({ isFollowing: true, followersCount: count?.count ?? 0 });
});

// POST /users/:username/unfollow
router.post("/users/:username/unfollow", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const [target] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  await db.delete(followsTable).where(and(eq(followsTable.followerId, req.userId!), eq(followsTable.followingId, target.id)));
  const [count] = await db.select({ count: sql<number>`count(*)::int` }).from(followsTable).where(eq(followsTable.followingId, target.id));
  res.json({ isFollowing: false, followersCount: count?.count ?? 0 });
});

// GET /users/:username/followers
router.get("/users/:username/followers", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const followers = await db.select({ userId: followsTable.followerId }).from(followsTable).where(eq(followsTable.followingId, user.id));
  if (!followers.length) { res.json([]); return; }

  const users = await db.select().from(usersTable).where(inArray(usersTable.id, followers.map(f => f.userId)));
  const result = await Promise.all(users.map(u => buildUserSummary(u, req.userId)));
  res.json(result);
});

// GET /users/:username/following
router.get("/users/:username/following", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const { username } = req.params;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username as string)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const following = await db.select({ userId: followsTable.followingId }).from(followsTable).where(eq(followsTable.followerId, user.id));
  if (!following.length) { res.json([]); return; }

  const users = await db.select().from(usersTable).where(inArray(usersTable.id, following.map(f => f.userId)));
  const result = await Promise.all(users.map(u => buildUserSummary(u, req.userId)));
  res.json(result);
});

export { buildUserSummary, buildUserProfile };
export default router;
