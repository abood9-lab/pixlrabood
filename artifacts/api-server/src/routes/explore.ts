import { Router, type IRouter } from "express";
import { db, usersTable, postsTable, postLikesTable, savedPostsTable, commentsTable } from "@workspace/db";
import { ilike, or, sql, desc, and, eq } from "drizzle-orm";
import { optionalAuth, requireAuth, type AuthRequest } from "../lib/auth";
import { buildUserSummary } from "./users";

const router: IRouter = Router();

// GET /explore/posts
router.get("/explore/posts", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const page = parseInt(String(req.query.page ?? "1"), 10);
  const limit = parseInt(String(req.query.limit ?? "20"), 10);
  const offset = (page - 1) * limit;

  const posts = await db.select().from(postsTable)
    .orderBy(desc(postsTable.createdAt))
    .limit(limit).offset(offset);

  const [total] = await db.select({ count: sql<number>`count(*)::int` }).from(postsTable);

  const result = await Promise.all(posts.map(async (post) => {
    const [author] = await db.select().from(usersTable).where(eq(usersTable.id, post.authorId)).limit(1);
    const [likes] = await db.select({ count: sql<number>`count(*)::int` }).from(postLikesTable).where(eq(postLikesTable.postId, post.id));
    const [comments] = await db.select({ count: sql<number>`count(*)::int` }).from(commentsTable).where(eq(commentsTable.postId, post.id));
    const isLiked = req.userId ? !!(await db.select().from(postLikesTable).where(and(eq(postLikesTable.postId, post.id), eq(postLikesTable.userId, req.userId!))).limit(1))[0] : false;
    const isSaved = req.userId ? !!(await db.select().from(savedPostsTable).where(and(eq(savedPostsTable.postId, post.id), eq(savedPostsTable.userId, req.userId!))).limit(1))[0] : false;
    return {
      id: post.id,
      caption: post.caption ?? null,
      mediaUrl: post.mediaUrl,
      mediaType: post.mediaType,
      likesCount: likes?.count ?? 0,
      commentsCount: comments?.count ?? 0,
      isLiked,
      isSaved,
      author: await buildUserSummary(author, req.userId),
      createdAt: post.createdAt.toISOString(),
    };
  }));

  res.json({ posts: result, hasMore: offset + limit < (total?.count ?? 0), total: total?.count ?? 0 });
});

// GET /search/users
router.get("/search/users", optionalAuth, async (req: AuthRequest, res): Promise<void> => {
  const q = String(req.query.q ?? "");
  const limit = parseInt(String(req.query.limit ?? "10"), 10);

  if (!q) { res.json([]); return; }

  const users = await db.select().from(usersTable)
    .where(or(ilike(usersTable.username, `%${q}%`), ilike(usersTable.fullName, `%${q}%`)))
    .limit(limit);

  const result = await Promise.all(users.map(u => buildUserSummary(u, req.userId)));
  res.json(result);
});

export default router;
