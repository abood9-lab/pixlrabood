import { createServer } from "http";
import { Server } from "socket.io";
import app from "./app";
import { logger } from "./lib/logger";
import { verifyToken } from "./lib/auth";

const rawPort = process.env["PORT"];
if (!rawPort) throw new Error("PORT environment variable is required but was not provided.");
const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) throw new Error(`Invalid PORT value: "${rawPort}"`);

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  path: "/api/socket.io",
});

app.set("io", io);

// Track online users: userId -> { socketId, lastSeen }
const onlineUsers = new Map<number, { socketId: string; connectedAt: number }>();

io.on("connection", (socket) => {
  const token = socket.handshake.auth?.token as string | undefined;
  let userId: number | undefined;

  if (token) {
    try {
      const payload = verifyToken(token);
      userId = payload.userId;
      socket.join(`user:${userId}`);

      // Mark online
      onlineUsers.set(userId, { socketId: socket.id, connectedAt: Date.now() });
      io.emit("user_online", { userId });

      logger.info({ userId }, "Socket authenticated");
    } catch {
      logger.warn({ socketId: socket.id }, "Socket auth failed");
    }
  }

  function resolveConvId(data: number | { conversationId: number }): number {
    return typeof data === "number" ? data : data.conversationId;
  }

  // Conversation rooms
  socket.on("join_conversation", (data: number | { conversationId: number }) => {
    socket.join(`conversation:${resolveConvId(data)}`);
  });

  socket.on("leave_conversation", (data: number | { conversationId: number }) => {
    socket.leave(`conversation:${resolveConvId(data)}`);
  });

  // Typing indicators
  socket.on("typing", (data: { conversationId: number; isVoice?: boolean }) => {
    socket.to(`conversation:${data.conversationId}`).emit("typing", {
      userId,
      conversationId: data.conversationId,
      isVoice: data.isVoice ?? false,
    });
  });

  socket.on("stop_typing", (data: { conversationId: number }) => {
    socket.to(`conversation:${data.conversationId}`).emit("stop_typing", {
      userId,
      conversationId: data.conversationId,
    });
  });

  // Read receipts
  socket.on("mark_read", (data: { conversationId: number }) => {
    socket.to(`conversation:${data.conversationId}`).emit("message_read", {
      userId,
      conversationId: data.conversationId,
    });
  });

  // Online status query
  socket.on("get_presence", (data: { userIds: number[] }, callback?: (res: Record<number, boolean>) => void) => {
    const result: Record<number, boolean> = {};
    for (const uid of data.userIds) {
      result[uid] = onlineUsers.has(uid);
    }
    if (typeof callback === "function") callback(result);
    else socket.emit("presence", result);
  });

  // Post comment rooms
  socket.on("join_post", (data: number | { postId: number }) => {
    const postId = typeof data === "number" ? data : data.postId;
    socket.join(`post:${postId}`);
  });

  socket.on("leave_post", (data: number | { postId: number }) => {
    const postId = typeof data === "number" ? data : data.postId;
    socket.leave(`post:${postId}`);
  });

  socket.on("disconnect", () => {
    if (userId) {
      onlineUsers.delete(userId);
      io.emit("user_offline", { userId, lastSeen: new Date().toISOString() });
    }
    logger.info({ socketId: socket.id, userId }, "Socket disconnected");
  });
});

httpServer.listen(port, () => {
  logger.info({ port }, "Server listening");
});
