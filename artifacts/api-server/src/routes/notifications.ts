import { Router, type IRouter } from "express";
import { db, usersTable, postsTable, notificationsTable } from "@workspace/db";
import { eq, sql, desc } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../lib/auth";
import { buildUserSummary } from "./users";

const router: IRouter = Router();

router.get("/notifications", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const page = parseInt(String(req.query.page ?? "1"), 10);
  const limit = parseInt(String(req.query.limit ?? "20"), 10);
  const offset = (page - 1) * limit;

  const notifications = await db.select().from(notificationsTable)
    .where(eq(notificationsTable.userId, req.userId!))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(limit).offset(offset);

  const result = await Promise.all(notifications.map(async (n) => {
    const [actor] = await db.select().from(usersTable).where(eq(usersTable.id, n.actorId)).limit(1);
    let postMediaUrl: string | null = null;
    if (n.postId) {
      const [post] = await db.select().from(postsTable).where(eq(postsTable.id, n.postId)).limit(1);
      postMediaUrl = post?.mediaUrl ?? null;
    }
    return {
      id: n.id,
      type: n.type,
      isRead: n.isRead,
      actor: await buildUserSummary(actor, req.userId),
      postId: n.postId ?? null,
      postMediaUrl,
      commentText: n.commentText ?? null,
      createdAt: n.createdAt.toISOString(),
    };
  }));

  res.json(result);
});

router.get("/notifications/unread-count", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, req.userId!));
  res.json({ count: row?.count ?? 0 });
});

router.post("/notifications/read-all", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  await db.execute(sql`UPDATE notifications SET is_read = true WHERE user_id = ${req.userId}`);
  res.json({ ok: true });
});

export default router;
