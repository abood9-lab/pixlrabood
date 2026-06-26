import { Router, type IRouter } from "express";
import {
  db, usersTable, conversationsTable, messagesTable, notificationsTable
} from "@workspace/db";
import { eq, and, or, desc, sql, lt, gt, ilike, ne, inArray } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../lib/auth";
import { CreateConversationBody, SendMessageBody, UploadMessageMediaBody } from "@workspace/api-zod";
import { buildUserSummary } from "./users";
import { uploadBase64 } from "../lib/cloudinary";
import type { Server as SocketServer } from "socket.io";

const router: IRouter = Router();

// Rate limiting (simple in-memory)
const rateLimitMap = new Map<number, { count: number; resetAt: number }>();
function checkRateLimit(userId: number, max = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(userId);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(userId, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count++;
  return true;
}

function getIo(req: AuthRequest): SocketServer | undefined {
  return (req as any).app.get("io");
}

function serializeMessage(m: typeof messagesTable.$inferSelect, replyTo?: typeof messagesTable.$inferSelect | null) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    text: m.isDeleted ? null : (m.text ?? null),
    mediaUrl: m.isDeleted ? null : (m.mediaUrl ?? null),
    mediaType: m.isDeleted ? null : (m.mediaType ?? null),
    isRead: m.isRead,
    isEdited: m.isEdited,
    isDeleted: m.isDeleted,
    reactions: (m.reactions as Record<string, number[]>) ?? {},
    isPinned: m.isPinned,
    starredBy: (m.starredBy as number[]) ?? [],
    clientId: m.clientId ?? null,
    replyToId: m.replyToId ?? null,
    replyTo: replyTo ? {
      id: replyTo.id,
      senderId: replyTo.senderId,
      text: replyTo.isDeleted ? null : (replyTo.text ?? null),
      mediaType: replyTo.isDeleted ? null : (replyTo.mediaType ?? null),
    } : null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

async function buildConversation(conv: typeof conversationsTable.$inferSelect, meId: number) {
  const otherId = conv.user1Id === meId ? conv.user2Id : conv.user1Id;
  const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, otherId)).limit(1);

  const [lastMsg] = await db.select().from(messagesTable)
    .where(and(eq(messagesTable.conversationId, conv.id), eq(messagesTable.isDeleted, false)))
    .orderBy(desc(messagesTable.createdAt)).limit(1);

  const [unreadRow] = await db.select({ count: sql<number>`count(*)::int` }).from(messagesTable)
    .where(and(
      eq(messagesTable.conversationId, conv.id),
      ne(messagesTable.senderId, meId),
      eq(messagesTable.isRead, false),
      eq(messagesTable.isDeleted, false),
    ));

  const isArchived = ((conv.isArchivedBy as number[]) ?? []).includes(meId);
  const isMuted = ((conv.isMutedBy as number[]) ?? []).includes(meId);

  return {
    id: conv.id,
    otherUser: await buildUserSummary(otherUser, meId),
    lastMessage: lastMsg
      ? (lastMsg.isDeleted ? "Message deleted" : (lastMsg.text ?? (lastMsg.mediaUrl ? `[${lastMsg.mediaType ?? "media"}]` : null)))
      : null,
    lastMessageAt: lastMsg?.createdAt?.toISOString() ?? conv.lastActivityAt?.toISOString() ?? null,
    unreadCount: unreadRow?.count ?? 0,
    isArchived,
    isMuted,
  };
}

// GET /conversations
router.get("/conversations", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const showArchived = req.query.archived === "true";
  const convs = await db.select().from(conversationsTable)
    .where(or(eq(conversationsTable.user1Id, req.userId!), eq(conversationsTable.user2Id, req.userId!)))
    .orderBy(desc(conversationsTable.lastActivityAt));

  const all = await Promise.all(convs.map(c => buildConversation(c, req.userId!)));
  const filtered = showArchived ? all.filter(c => c.isArchived) : all.filter(c => !c.isArchived);
  res.json(filtered);
});

// POST /conversations
router.post("/conversations", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreateConversationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [otherUser] = await db.select().from(usersTable)
    .where(or(
      eq(usersTable.username, parsed.data.username),
      sql`LOWER(${usersTable.username}) = LOWER(${parsed.data.username})`
    )).limit(1);
  if (!otherUser) { res.status(404).json({ error: "User not found" }); return; }
  if (otherUser.id === req.userId) { res.status(400).json({ error: "Cannot message yourself" }); return; }

  const [existing] = await db.select().from(conversationsTable)
    .where(or(
      and(eq(conversationsTable.user1Id, req.userId!), eq(conversationsTable.user2Id, otherUser.id)),
      and(eq(conversationsTable.user1Id, otherUser.id), eq(conversationsTable.user2Id, req.userId!))
    )).limit(1);

  if (existing) { res.json(await buildConversation(existing, req.userId!)); return; }

  const [conv] = await db.insert(conversationsTable)
    .values({ user1Id: req.userId!, user2Id: otherUser.id })
    .returning();
  res.json(await buildConversation(conv, req.userId!));
});

// PATCH /conversations/:conversationId — archive / mute
router.patch("/conversations/:conversationId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const convId = parseInt(String(req.params.conversationId), 10);
  const { action } = req.body as { action: "archive" | "unarchive" | "mute" | "unmute" };

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }

  const meId = req.userId!;
  let archivedBy = (conv.isArchivedBy as number[]) ?? [];
  let mutedBy = (conv.isMutedBy as number[]) ?? [];

  if (action === "archive") archivedBy = [...new Set([...archivedBy, meId])];
  if (action === "unarchive") archivedBy = archivedBy.filter(id => id !== meId);
  if (action === "mute") mutedBy = [...new Set([...mutedBy, meId])];
  if (action === "unmute") mutedBy = mutedBy.filter(id => id !== meId);

  await db.update(conversationsTable).set({ isArchivedBy: archivedBy, isMutedBy: mutedBy }).where(eq(conversationsTable.id, convId));
  res.json({ ok: true });
});

// GET /conversations/:conversationId/messages
router.get("/conversations/:conversationId/messages", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);
  const limit = Math.min(parseInt(String(req.query.limit ?? "40"), 10), 100);
  const before = req.query.before ? parseInt(String(req.query.before), 10) : undefined;
  const after = req.query.after ? parseInt(String(req.query.after), 10) : undefined;

  const conditions = [eq(messagesTable.conversationId, conversationId)];
  if (before) conditions.push(lt(messagesTable.id, before));
  if (after) conditions.push(gt(messagesTable.id, after));

  const msgs = await db.select().from(messagesTable)
    .where(and(...conditions))
    .orderBy(desc(messagesTable.createdAt))
    .limit(limit);

  // Fetch reply-to messages
  const replyIds = msgs.map(m => m.replyToId).filter(Boolean) as number[];
  const replyMsgs = replyIds.length
    ? await db.select().from(messagesTable).where(inArray(messagesTable.id, replyIds))
    : [];
  const replyMap = new Map(replyMsgs.map(m => [m.id, m]));

  res.json({
    messages: msgs.reverse().map(m => serializeMessage(m, replyMap.get(m.replyToId ?? -1) ?? null)),
    hasMore: msgs.length === limit,
  });
});

// POST /conversations/:conversationId/messages
router.post("/conversations/:conversationId/messages", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);

  if (!checkRateLimit(req.userId!)) {
    res.status(429).json({ error: "Too many messages. Slow down." });
    return;
  }

  const parsed = SendMessageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, conversationId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }

  // Deduplication by clientId
  const clientId = (req.body as any).clientId as string | undefined;
  if (clientId) {
    const [existing] = await db.select().from(messagesTable)
      .where(and(eq(messagesTable.conversationId, conversationId), eq(messagesTable.clientId, clientId))).limit(1);
    if (existing) { res.status(200).json(serializeMessage(existing)); return; }
  }

  // Validate replyToId
  const replyToId = (req.body as any).replyToId as number | undefined;
  if (replyToId) {
    const [replyMsg] = await db.select().from(messagesTable)
      .where(and(eq(messagesTable.id, replyToId), eq(messagesTable.conversationId, conversationId))).limit(1);
    if (!replyMsg) { res.status(400).json({ error: "Reply target not found" }); return; }
  }

  const [msg] = await db.insert(messagesTable).values({
    conversationId,
    senderId: req.userId!,
    text: parsed.data.text,
    mediaUrl: parsed.data.mediaUrl,
    mediaType: parsed.data.mediaType,
    replyToId: replyToId ?? null,
    clientId: clientId ?? null,
  }).returning();

  // Update conversation last activity
  await db.update(conversationsTable)
    .set({ lastActivityAt: new Date() })
    .where(eq(conversationsTable.id, conversationId));

  const recipientId = conv.user1Id === req.userId ? conv.user2Id : conv.user1Id;
  await db.insert(notificationsTable).values({ userId: recipientId, actorId: req.userId!, type: "message" });

  // Get reply message if any
  let replyMsg: typeof messagesTable.$inferSelect | null = null;
  if (replyToId) {
    const [r] = await db.select().from(messagesTable).where(eq(messagesTable.id, replyToId)).limit(1);
    replyMsg = r ?? null;
  }

  const msgData = serializeMessage(msg, replyMsg);
  const io = getIo(req);
  if (io) {
    io.to(`conversation:${conversationId}`).emit("new_message", msgData);
    io.to(`user:${recipientId}`).emit("new_message", msgData);
  }

  res.status(201).json(msgData);
});

// PATCH /messages/:messageId — edit
router.patch("/messages/:messageId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const msgId = parseInt(String(req.params.messageId), 10);
  const { text } = req.body as { text: string };

  if (!text?.trim()) { res.status(400).json({ error: "Text required" }); return; }
  if (text.length > 4000) { res.status(400).json({ error: "Message too long" }); return; }

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, msgId)).limit(1);
  if (!msg) { res.status(404).json({ error: "Not found" }); return; }
  if (msg.senderId !== req.userId) { res.status(403).json({ error: "Not your message" }); return; }
  if (msg.isDeleted) { res.status(400).json({ error: "Deleted message" }); return; }
  if (msg.mediaType && !msg.text) { res.status(400).json({ error: "Cannot edit media messages" }); return; }

  const [updated] = await db.update(messagesTable)
    .set({ text: text.trim(), isEdited: true, updatedAt: new Date() })
    .where(eq(messagesTable.id, msgId))
    .returning();

  const msgData = serializeMessage(updated);
  const io = getIo(req);
  if (io) io.to(`conversation:${msg.conversationId}`).emit("message_edited", msgData);

  res.json(msgData);
});

// DELETE /messages/:messageId — soft delete
router.delete("/messages/:messageId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const msgId = parseInt(String(req.params.messageId), 10);

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, msgId)).limit(1);
  if (!msg) { res.status(404).json({ error: "Not found" }); return; }
  if (msg.senderId !== req.userId) { res.status(403).json({ error: "Not your message" }); return; }

  const [updated] = await db.update(messagesTable)
    .set({ isDeleted: true, text: null, mediaUrl: null, updatedAt: new Date() })
    .where(eq(messagesTable.id, msgId))
    .returning();

  const msgData = serializeMessage(updated);
  const io = getIo(req);
  if (io) io.to(`conversation:${msg.conversationId}`).emit("message_deleted", msgData);

  res.json(msgData);
});

// POST /messages/:messageId/react — toggle emoji reaction
router.post("/messages/:messageId/react", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const msgId = parseInt(String(req.params.messageId), 10);
  const { emoji } = req.body as { emoji: string };

  const ALLOWED = ["❤️", "👍", "😂", "🔥", "😮", "😢", "👎", "🎉"];
  if (!emoji || !ALLOWED.includes(emoji)) { res.status(400).json({ error: "Invalid emoji" }); return; }

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, msgId)).limit(1);
  if (!msg || msg.isDeleted) { res.status(404).json({ error: "Not found" }); return; }

  const reactions = (msg.reactions as Record<string, number[]>) ?? {};
  const users = reactions[emoji] ?? [];
  const meId = req.userId!;

  if (users.includes(meId)) {
    reactions[emoji] = users.filter(id => id !== meId);
    if (reactions[emoji].length === 0) delete reactions[emoji];
  } else {
    reactions[emoji] = [...users, meId];
  }

  const [updated] = await db.update(messagesTable)
    .set({ reactions, updatedAt: new Date() })
    .where(eq(messagesTable.id, msgId))
    .returning();

  const msgData = serializeMessage(updated);
  const io = getIo(req);
  if (io) io.to(`conversation:${msg.conversationId}`).emit("message_reaction", msgData);

  res.json(msgData);
});

// POST /messages/:messageId/pin — toggle pin
router.post("/messages/:messageId/pin", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const msgId = parseInt(String(req.params.messageId), 10);

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, msgId)).limit(1);
  if (!msg) { res.status(404).json({ error: "Not found" }); return; }

  const [updated] = await db.update(messagesTable)
    .set({ isPinned: !msg.isPinned })
    .where(eq(messagesTable.id, msgId))
    .returning();

  const msgData = serializeMessage(updated);
  const io = getIo(req);
  if (io) io.to(`conversation:${msg.conversationId}`).emit("message_pinned", msgData);

  res.json(msgData);
});

// POST /messages/:messageId/star — toggle star for current user
router.post("/messages/:messageId/star", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const msgId = parseInt(String(req.params.messageId), 10);
  const meId = req.userId!;

  const [msg] = await db.select().from(messagesTable).where(eq(messagesTable.id, msgId)).limit(1);
  if (!msg) { res.status(404).json({ error: "Not found" }); return; }

  const starredBy = (msg.starredBy as number[]) ?? [];
  const newStarredBy = starredBy.includes(meId)
    ? starredBy.filter(id => id !== meId)
    : [...starredBy, meId];

  const [updated] = await db.update(messagesTable)
    .set({ starredBy: newStarredBy })
    .where(eq(messagesTable.id, msgId))
    .returning();

  res.json(serializeMessage(updated));
});

// GET /conversations/:conversationId/pinned
router.get("/conversations/:conversationId/pinned", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);
  const msgs = await db.select().from(messagesTable)
    .where(and(eq(messagesTable.conversationId, conversationId), eq(messagesTable.isPinned, true), eq(messagesTable.isDeleted, false)))
    .orderBy(desc(messagesTable.createdAt));
  res.json(msgs.map(m => serializeMessage(m)));
});

// GET /conversations/:conversationId/starred
router.get("/conversations/:conversationId/starred", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);
  const meId = req.userId!;
  const msgs = await db.select().from(messagesTable)
    .where(and(eq(messagesTable.conversationId, conversationId), eq(messagesTable.isDeleted, false)))
    .orderBy(desc(messagesTable.createdAt));
  const starred = msgs.filter(m => ((m.starredBy as number[]) ?? []).includes(meId));
  res.json(starred.map(m => serializeMessage(m)));
});

// GET /conversations/:conversationId/search
router.get("/conversations/:conversationId/search", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);
  const q = String(req.query.q ?? "").trim();
  if (!q || q.length < 2) { res.json([]); return; }

  const msgs = await db.select().from(messagesTable)
    .where(and(
      eq(messagesTable.conversationId, conversationId),
      eq(messagesTable.isDeleted, false),
      ilike(messagesTable.text, `%${q}%`)
    ))
    .orderBy(desc(messagesTable.createdAt))
    .limit(30);

  res.json(msgs.map(m => serializeMessage(m)));
});

// POST /conversations/:conversationId/read
router.post("/conversations/:conversationId/read", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const conversationId = parseInt(String(req.params.conversationId), 10);
  await db.update(messagesTable)
    .set({ isRead: true })
    .where(and(eq(messagesTable.conversationId, conversationId), ne(messagesTable.senderId, req.userId!)));
  res.json({ ok: true });
});

// GET /conversations/unread-count
router.get("/conversations/unread-count", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(messagesTable)
    .where(and(
      ne(messagesTable.senderId, req.userId!),
      eq(messagesTable.isRead, false),
      eq(messagesTable.isDeleted, false),
      sql`${messagesTable.conversationId} IN (
        SELECT id FROM conversations WHERE user1_id = ${req.userId!} OR user2_id = ${req.userId!}
      )`
    ));
  res.json({ count: row?.count ?? 0 });
});

// POST /messages/upload — upload media
router.post("/messages/upload", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = UploadMessageMediaBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  try {
    const result = await uploadBase64(parsed.data.data, parsed.data.mimeType, "pixlr/messages");
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    req.log.error({ err }, msg);
    res.status(500).json({ error: msg });
  }
});

// POST /messages/upload-voice — upload voice message
router.post("/messages/upload-voice", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const { data, mimeType } = req.body as { data: string; mimeType: string };
  if (!data || !mimeType?.startsWith("audio/")) {
    res.status(400).json({ error: "Invalid audio data" });
    return;
  }
  try {
    const result = await uploadBase64(data, mimeType, "pixlr/voice");
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    req.log.error({ err }, msg);
    res.status(500).json({ error: msg });
  }
});

export default router;
