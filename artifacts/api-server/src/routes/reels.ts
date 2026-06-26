import { Router, type IRouter } from "express";
import { db, usersTable, postsTable, postLikesTable, commentsTable, savedPostsTable, notificationsTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { requireAuth, optionalAuth, type AuthRequest } from "../lib/auth";
import { buildUserSummary } from "./users";
import { uploadBase64 } from "../lib/cloudinary";
import { CreatePostBody, CreateCommentBody } from "@workspace/api-zod";
import type { Server as SocketServer } from "socket.io";

const router: IRouter = Router();

async function buildReel(post: typeof postsTable.$inferSelect, meId?: number) {
  const [author] = await db.select().from(usersTable).where(eq(usersTable.id, post.authorId)).limit(1);
  if (!author) throw new Error("Author not found");

  const [likesRow] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, post.id));
  const [commentsRow] = await db.select({ count: sql<number>`count(*)::int` }).from(commentsTable).where(eq(commentsTable.postId, post.id));

  const isLiked = meId
    ? !!(await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, post.id), eq(postLikesTable.userId, meId))).limit(1))[0]
    : false;

  const isSaved = meId
    ? !!(await db.select().from(savedPostsTable).where(and(eq(savedPostsTable.postId, post.id), eq(savedPostsTable.userId, meId))).limit(1))[0]
    : false;

  return {
    id: post.id,
    caption: post.caption ?? null,
    mediaUrl: post.mediaUrl,
    mediaType: post.mediaType,
    likesCount: likesRow?.count ?? 0,
    commentsCount: commentsRow?.count ?? 0,
    isLiked,
    isSaved,
    author: await buildUserSummary(author, meId),
    createdAt: post.createdAt.toISOString(),
  };
}

// GET /reels - returns video posts as reel feed
router.get("/reels", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const limit = Math.min(parseInt(String(req.query.limit ?? "20"), 10), 50);
  const offset = parseInt(String(req.query.offset ?? "0"), 10);

  const posts = await db.select().from(postsTable)
    .where(eq(postsTable.mediaType, "video"))
    .orderBy(desc(postsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const reels = await Promise.all(posts.map((p) => buildReel(p, req.userId)));
  res.json({ reels, hasMore: posts.length === limit });
});

// POST /reels - upload a reel (video post)
router.post("/reels", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreatePostBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  if (parsed.data.mediaType !== "video") {
    res.status(400).json({ error: "Reels must be video posts" });
    return;
  }

  const mediaUrl = parsed.data.mediaUrl;

  const [post] = await db.insert(postsTable).values({
    authorId: req.userId!,
    caption: parsed.data.caption,
    mediaUrl: mediaUrl!,
    mediaType: "video",
  }).returning();

  res.status(201).json(await buildReel(post, req.userId));
});

// GET /reels/:reelId
router.get("/reels/:reelId", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const reelId = parseInt(String(req.params.reelId), 10);
  const [post] = await db.select().from(postsTable)
    .where(and(eq(postsTable.id, reelId), eq(postsTable.mediaType, "video"))).limit(1);

  if (!post) { res.status(404).json({ error: "Reel not found" }); return; }
  res.json(await buildReel(post, req.userId));
});

// POST /reels/:reelId/like
router.post("/reels/:reelId/like", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const reelId = parseInt(String(req.params.reelId), 10);
  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, reelId)).limit(1);
  if (!post) { res.status(404).json({ error: "Reel not found" }); return; }

  const [existing] = await db.select().from(postLikesTable)
    .where(and(eq(postLikesTable.postId, reelId), eq(postLikesTable.userId, req.userId!))).limit(1);

  if (existing) {
    await db.delete(postLikesTable).where(and(eq(postLikesTable.postId, reelId), eq(postLikesTable.userId, req.userId!)));
  } else {
    await db.insert(postLikesTable).values({ postId: reelId, userId: req.userId! });
    if (post.authorId !== req.userId) {
      await db.insert(notificationsTable).values({ userId: post.authorId, actorId: req.userId!, type: "like", postId: reelId });
    }
  }

  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, reelId));
  res.json({ liked: !existing, likesCount: row?.count ?? 0 });
});

// GET /reels/:reelId/comments
router.get("/reels/:reelId/comments", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const reelId = parseInt(String(req.params.reelId), 10);
  const rows = await db.select().from(commentsTable)
    .where(eq(commentsTable.postId, reelId))
    .orderBy(desc(commentsTable.createdAt))
    .limit(50);

  const result = await Promise.all(rows.map(async (c) => {
    const [author] = await db.select().from(usersTable).where(eq(usersTable.id, c.authorId)).limit(1);
    return {
      id: c.id,
      text: c.text,
      author: author ? await buildUserSummary(author, req.userId) : null,
      createdAt: c.createdAt.toISOString(),
    };
  }));

  res.json(result);
});

// POST /reels/:reelId/comments
router.post("/reels/:reelId/comments", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const reelId = parseInt(String(req.params.reelId), 10);
  const parsed = CreateCommentBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, reelId)).limit(1);
  if (!post) { res.status(404).json({ error: "Reel not found" }); return; }

  const [comment] = await db.insert(commentsTable).values({
    postId: reelId,
    authorId: req.userId!,
    text: parsed.data.text,
  }).returning();

  if (post.authorId !== req.userId) {
    await db.insert(notificationsTable).values({ userId: post.authorId, actorId: req.userId!, type: "comment", postId: reelId });
  }

  const [author] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);

  res.status(201).json({
    id: comment.id,
    text: comment.text,
    author: author ? await buildUserSummary(author, req.userId) : null,
    createdAt: comment.createdAt.toISOString(),
  });
});

export default router;
