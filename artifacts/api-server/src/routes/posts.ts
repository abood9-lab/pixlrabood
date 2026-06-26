import { Router, type IRouter } from "express";
import { db, usersTable, postsTable, followsTable, postLikesTable, savedPostsTable, commentsTable, commentLikesTable, notificationsTable } from "@workspace/db";
import { eq, and, sql, inArray, desc } from "drizzle-orm";
import { requireAuth, optionalAuth, type AuthRequest } from "../lib/auth";
import { CreatePostBody, UpdatePostBody, UploadPostMediaBody, CreateCommentBody } from "@workspace/api-zod";
import { uploadBase64 } from "../lib/cloudinary";
import { buildUserSummary } from "./users";

const router: IRouter = Router();

async function buildPost(post: typeof postsTable.$inferSelect, meId?: number) {
  const [author] = await db.select().from(usersTable).where(eq(usersTable.id, post.authorId)).limit(1);
  const [likes] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, post.id));
  const [comments] = await db.select({ count: sql<number>`count(*)::int` }).from(commentsTable).where(eq(commentsTable.postId, post.id));
  const isLiked = meId ? !!(await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, post.id), eq(postLikesTable.userId, meId))).limit(1))[0] : false;
  const isSaved = meId ? !!(await db.select().from(savedPostsTable).where(and(eq(savedPostsTable.postId, post.id), eq(savedPostsTable.userId, meId))).limit(1))[0] : false;

  return {
    id: post.id,
    caption: post.caption ?? null,
    mediaUrl: post.mediaUrl,
    mediaType: post.mediaType,
    likesCount: likes?.count ?? 0,
    commentsCount: comments?.count ?? 0,
    isLiked,
    isSaved,
    author: await buildUserSummary(author, meId),
    createdAt: post.createdAt.toISOString(),
  };
}

// GET /posts/feed
router.get("/posts/feed", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const page = parseInt(String(req.query.page ?? "1"), 10);
  const limit = parseInt(String(req.query.limit ?? "10"), 10);
  const offset = (page - 1) * limit;

  const following = await db.select({ id: followsTable.followingId }).from(followsTable).where(eq(followsTable.followerId, req.userId!));
  const authorIds = [...following.map(f => f.id), req.userId!];

  const posts = await db.select().from(postsTable).where(inArray(postsTable.authorId, authorIds))
    .orderBy(desc(postsTable.createdAt)).limit(limit).offset(offset);

  const [total] = await db.select({ count: sql<number>`count(*)::int` }).from(postsTable).where(inArray(postsTable.authorId, authorIds));
  const result = await Promise.all(posts.map(p => buildPost(p, req.userId)));
  res.json({ posts: result, hasMore: offset + limit < (total?.count ?? 0), total: total?.count ?? 0 });
});

// POST /posts
router.post("/posts", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreatePostBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [post] = await db.insert(postsTable).values({
    authorId: req.userId!,
    caption: parsed.data.caption,
    mediaUrl: parsed.data.mediaUrl,
    mediaType: parsed.data.mediaType,
  }).returning();

  res.status(201).json(await buildPost(post, req.userId));
});

// POST /posts/upload
router.post("/posts/upload", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = UploadPostMediaBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  try {
    const result = await uploadBase64(parsed.data.data, parsed.data.mimeType, "pixlr/posts");
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    req.log.error({ err }, msg);
    res.status(500).json({ error: msg });
  }
});

// GET /posts/:postId
router.get("/posts/:postId", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }
  res.json(await buildPost(post, req.userId));
});

// PATCH /posts/:postId
router.patch("/posts/:postId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const parsed = UpdatePostBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }
  if (post.authorId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const [updated] = await db.update(postsTable).set({ caption: parsed.data.caption }).where(eq(postsTable.id, postId)).returning();
  res.json(await buildPost(updated, req.userId));
});

// DELETE /posts/:postId
router.delete("/posts/:postId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }
  if (post.authorId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  await db.delete(postLikesTable).where(eq(postLikesTable.postId, postId));
  await db.delete(savedPostsTable).where(eq(savedPostsTable.postId, postId));
  await db.delete(commentsTable).where(eq(commentsTable.postId, postId));
  await db.delete(postsTable).where(eq(postsTable.id, postId));
  res.sendStatus(204);
});

// POST /posts/:postId/like
router.post("/posts/:postId/like", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }

  const [existing] = await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, req.userId!))).limit(1);
  let isLiked: boolean;
  if (existing) {
    await db.delete(postLikesTable).where(eq(postLikesTable.id, existing.id));
    isLiked = false;
  } else {
    await db.insert(postLikesTable).values({ postId, userId: req.userId! });
    isLiked = true;
    if (post.authorId !== req.userId) {
      await db.insert(notificationsTable).values({ userId: post.authorId, actorId: req.userId!, type: "like", postId });
    }
  }
  const [count] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, postId));
  res.json({ isLiked, likesCount: count?.count ?? 0 });
});

// POST /posts/:postId/save
router.post("/posts/:postId/save", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const [existing] = await db.select().from(savedPostsTable).where(and(eq(savedPostsTable.postId, postId), eq(savedPostsTable.userId, req.userId!))).limit(1);
  if (existing) {
    await db.delete(savedPostsTable).where(eq(savedPostsTable.id, existing.id));
    res.json({ isSaved: false });
  } else {
    await db.insert(savedPostsTable).values({ postId, userId: req.userId! });
    res.json({ isSaved: true });
  }
});

// GET /posts/:postId/comments
router.get("/posts/:postId/comments", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);

  const allComments = await db.select().from(commentsTable).where(eq(commentsTable.postId, postId)).orderBy(commentsTable.createdAt);

  async function buildComment(comment: typeof commentsTable.$inferSelect): Promise<unknown> {
    const [author] = await db.select().from(usersTable).where(eq(usersTable.id, comment.authorId)).limit(1);
    const [likes] = await db.select({ count: sql<number>`count(*)::int` }).from(commentLikesTable).where(eq(commentLikesTable.commentId, comment.id));
    const isLiked = req.userId ? !!(await db.select().from(commentLikesTable).where(and(eq(commentLikesTable.commentId, comment.id), eq(commentLikesTable.userId, req.userId!))).limit(1))[0] : false;
    const replies = allComments.filter(c => c.parentId === comment.id);
    return {
      id: comment.id,
      text: comment.text,
      author: await buildUserSummary(author, req.userId),
      parentId: comment.parentId ?? null,
      likesCount: likes?.count ?? 0,
      isLiked,
      replies: await Promise.all(replies.map(buildComment)),
      createdAt: comment.createdAt.toISOString(),
    };
  }

  const topLevel = allComments.filter(c => !c.parentId);
  res.json(await Promise.all(topLevel.map(buildComment)));
});

// POST /posts/:postId/comments
router.post("/posts/:postId/comments", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const parsed = CreateCommentBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }

  const [comment] = await db.insert(commentsTable).values({
    postId,
    authorId: req.userId!,
    text: parsed.data.text,
    parentId: parsed.data.parentId,
  }).returning();

  if (post.authorId !== req.userId) {
    await db.insert(notificationsTable).values({ userId: post.authorId, actorId: req.userId!, type: "comment", postId, commentText: parsed.data.text });
  }

  const [author] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  const payload = {
    id: comment.id,
    text: comment.text,
    author: await buildUserSummary(author, req.userId),
    parentId: comment.parentId ?? null,
    likesCount: 0,
    isLiked: false,
    replies: [],
    createdAt: comment.createdAt.toISOString(),
  };

  const io = req.app.get("io");
  if (io) io.to(`post:${postId}`).emit("new_comment", { postId, comment: payload });

  res.status(201).json(payload);
});

// DELETE /comments/:commentId
router.delete("/comments/:commentId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.commentId) ? req.params.commentId[0] : req.params.commentId;
  const commentId = parseInt(raw, 10);
  const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, commentId)).limit(1);
  if (!comment) { res.status(404).json({ error: "Comment not found" }); return; }
  if (comment.authorId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const postId = comment.postId;
  await db.delete(commentLikesTable).where(eq(commentLikesTable.commentId, commentId));
  await db.delete(commentsTable).where(eq(commentsTable.id, commentId));

  const io = req.app.get("io");
  if (io) io.to(`post:${postId}`).emit("delete_comment", { postId, commentId });

  res.sendStatus(204);
});

// POST /posts/:postId/report
router.post("/posts/:postId/report", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.postId) ? req.params.postId[0] : req.params.postId;
  const postId = parseInt(raw, 10);
  const { reason } = req.body as { reason?: string };

  const [post] = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }

  req.log.info({ postId, reporterId: req.userId, reason }, "Post reported");
  res.json({ success: true });
});

// POST /comments/:commentId/like
router.post("/comments/:commentId/like", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.commentId) ? req.params.commentId[0] : req.params.commentId;
  const commentId = parseInt(raw, 10);
  const [existing] = await db.select().from(commentLikesTable).where(and(eq(commentLikesTable.commentId, commentId), eq(commentLikesTable.userId, req.userId!))).limit(1);
  let isLiked: boolean;
  if (existing) {
    await db.delete(commentLikesTable).where(eq(commentLikesTable.id, existing.id));
    isLiked = false;
  } else {
    await db.insert(commentLikesTable).values({ commentId, userId: req.userId! });
    isLiked = true;
  }
  const [count] = await db.select({ count: sql<number>`count(*)::int` }).from(commentLikesTable).where(eq(commentLikesTable.commentId, commentId));
  res.json({ isLiked, likesCount: count?.count ?? 0 });
});

export default router;
