import { Router, type IRouter } from "express";
import { db, usersTable, followsTable, storiesTable, storyViewsTable, storyReactionsTable } from "@workspace/db";
import { eq, and, sql, inArray, gt, desc } from "drizzle-orm";
import { requireAuth, optionalAuth, type AuthRequest } from "../lib/auth";
import { CreateStoryBody, UploadStoryMediaBody, ReactToStoryBody } from "@workspace/api-zod";
import { uploadBase64 } from "../lib/cloudinary";
import { buildUserSummary } from "./users";

const router: IRouter = Router();

function expiresAt24h() {
  const d = new Date();
  d.setHours(d.getHours() + 24);
  return d;
}

async function buildStory(story: typeof storiesTable.$inferSelect, meId?: number) {
  const [author] = await db.select().from(usersTable).where(eq(usersTable.id, story.authorId)).limit(1);
  const [views] = await db.select({ count: sql<number>`count(*)::int` }).from(storyViewsTable).where(eq(storyViewsTable.storyId, story.id));
  const isViewed = meId ? !!(await db.select().from(storyViewsTable).where(and(eq(storyViewsTable.storyId, story.id), eq(storyViewsTable.userId, meId))).limit(1))[0] : false;
  return {
    id: story.id,
    mediaUrl: story.mediaUrl,
    mediaType: story.mediaType,
    viewsCount: views?.count ?? 0,
    isViewed,
    author: await buildUserSummary(author, meId),
    expiresAt: story.expiresAt.toISOString(),
    createdAt: story.createdAt.toISOString(),
  };
}

// GET /stories/feed
router.get("/stories/feed", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const following = await db.select({ id: followsTable.followingId }).from(followsTable).where(eq(followsTable.followerId, req.userId!));
  const authorIds = [...following.map(f => f.id), req.userId!];

  const now = new Date();
  const stories = await db.select().from(storiesTable)
    .where(and(inArray(storiesTable.authorId, authorIds), gt(storiesTable.expiresAt, now)))
    .orderBy(desc(storiesTable.createdAt));

  const byUser = new Map<number, typeof storiesTable.$inferSelect[]>();
  for (const story of stories) {
    if (!byUser.has(story.authorId)) byUser.set(story.authorId, []);
    byUser.get(story.authorId)!.push(story);
  }

  const result = await Promise.all(Array.from(byUser.entries()).map(async ([authorId, userStories]) => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, authorId)).limit(1);
    const builtStories = await Promise.all(userStories.map(s => buildStory(s, req.userId)));
    const hasUnviewed = builtStories.some(s => !s.isViewed);
    return {
      user: await buildUserSummary(user, req.userId),
      stories: builtStories,
      hasUnviewed,
    };
  }));

  res.json(result);
});

// POST /stories
router.post("/stories", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreateStoryBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [story] = await db.insert(storiesTable).values({
    authorId: req.userId!,
    mediaUrl: parsed.data.mediaUrl,
    mediaType: parsed.data.mediaType,
    expiresAt: expiresAt24h(),
  }).returning();

  res.status(201).json(await buildStory(story, req.userId));
});

// POST /stories/upload
router.post("/stories/upload", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = UploadStoryMediaBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  try {
    const result = await uploadBase64(parsed.data.data, parsed.data.mimeType, "pixlr/stories");
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    req.log.error({ err }, msg);
    res.status(500).json({ error: msg });
  }
});

// POST /stories/:storyId/view
router.post("/stories/:storyId/view", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.storyId) ? req.params.storyId[0] : req.params.storyId;
  const storyId = parseInt(raw, 10);
  const existing = await db.select().from(storyViewsTable).where(and(eq(storyViewsTable.storyId, storyId), eq(storyViewsTable.userId, req.userId!))).limit(1);
  if (!existing.length) {
    await db.insert(storyViewsTable).values({ storyId, userId: req.userId! });
  }
  res.json({ ok: true });
});

// GET /stories/:storyId/viewers
router.get("/stories/:storyId/viewers", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.storyId) ? req.params.storyId[0] : req.params.storyId;
  const storyId = parseInt(raw, 10);
  const views = await db.select({ userId: storyViewsTable.userId }).from(storyViewsTable).where(eq(storyViewsTable.storyId, storyId));
  if (!views.length) { res.json([]); return; }

  const users = await db.select().from(usersTable).where(inArray(usersTable.id, views.map(v => v.userId)));
  const result = await Promise.all(users.map(u => buildUserSummary(u, req.userId)));
  res.json(result);
});

// POST /stories/:storyId/react
router.post("/stories/:storyId/react", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.storyId) ? req.params.storyId[0] : req.params.storyId;
  const storyId = parseInt(raw, 10);
  const parsed = ReactToStoryBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  await db.insert(storyReactionsTable).values({ storyId, userId: req.userId!, emoji: parsed.data.emoji });
  res.json({ ok: true });
});

export default router;
