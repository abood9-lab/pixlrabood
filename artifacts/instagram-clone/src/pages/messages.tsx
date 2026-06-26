import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  useGetConversations,
  useGetMessages,
  useSendMessage,
  useCreateConversation,
  getGetMessagesQueryKey,
  getGetConversationsQueryKey,
  useMarkConversationRead,
} from "@workspace/api-client-react";
import type { Conversation } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { getSocket } from "@/lib/socket";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MessageCircle, PencilLine, ArrowLeft, Search, X,
  Pin, Star, Archive, BellOff, Bell, ChevronDown,
  Wifi, WifiOff,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, format, isToday, isYesterday } from "date-fns";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";
import { MessageBubble, type ChatMessage } from "@/components/chat/MessageBubble";
import { MessageInput } from "@/components/chat/MessageInput";

const BASE_URL = import.meta.env.BASE_URL ?? "/";

async function apiRequest(path: string, opts: RequestInit = {}) {
  const token = localStorage.getItem("pixlr_token") ?? "";
  const r = await fetch(`${BASE_URL}api/${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opts.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Returns a valid Date or null if the string is missing/invalid. */
function safeDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

function formatConvTime(dateStr: string | null | undefined) {
  const d = safeDate(dateStr);
  if (!d) return "";
  if (isToday(d)) return format(d, "h:mm a");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "MMM d");
}

function generateClientId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// Offline queue for failed messages
interface QueuedMessage {
  clientId: string;
  conversationId: number;
  text?: string;
  mediaUrl?: string;
  mediaType?: string;
  replyToId?: number;
}

export default function Messages() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

  // Conversation state
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messageText, setMessageText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [otherTypingVoice, setOtherTypingVoice] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [newConvUsername, setNewConvUsername] = useState("");

  // Advanced features
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState<ChatMessage[]>([]);
  const [showPinned, setShowPinned] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [starredMessages, setStarredMessages] = useState<ChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<Set<number>>(new Set());
  const [lastSeen, setLastSeen] = useState<Record<number, string>>({});
  const [isConnected, setIsConnected] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<QueuedMessage[]>([]);

  // Messages pagination
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesTopRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const topObserverRef = useRef<IntersectionObserver | null>(null);

  // API hooks
  const { data: conversations } = useGetConversations();
  const sendMutation = useSendMessage();
  const markReadMutation = useMarkConversationRead();
  const createConvMutation = useCreateConversation();

  const activeConv = conversations?.find((c) => c.id === activeConvId);
  const otherUserId = activeConv ? (activeConv as any).otherUser?.id : null;
  const isOtherOnline = otherUserId ? onlineUsers.has(otherUserId) : false;

  // Load messages for active conversation
  useEffect(() => {
    if (!activeConvId) { setLocalMessages([]); return; }
    setLocalMessages([]);
    setHasMoreMessages(false);
    apiRequest(`conversations/${activeConvId}/messages?limit=40`)
      .then((res: any) => {
        setLocalMessages(Array.isArray(res.messages) ? res.messages : Array.isArray(res) ? res : []);
        setHasMoreMessages(res.hasMore ?? false);
      })
      .catch(() => {});
  }, [activeConvId]);

  // Infinite scroll: load more messages when scrolled to top
  useEffect(() => {
    if (!messagesTopRef.current) return;
    topObserverRef.current?.disconnect();
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && hasMoreMessages && !isLoadingMore && localMessages.length > 0) {
        const oldest = localMessages[0];
        if (!oldest) return;
        setIsLoadingMore(true);
        apiRequest(`conversations/${activeConvId}/messages?limit=30&before=${oldest.id}`)
          .then((res: any) => {
            const older: ChatMessage[] = Array.isArray(res.messages) ? res.messages : Array.isArray(res) ? res : [];
            setLocalMessages(prev => [...older, ...prev]);
            setHasMoreMessages(res.hasMore ?? false);
          })
          .catch(() => {})
          .finally(() => setIsLoadingMore(false));
      }
    }, { threshold: 0.1 });
    observer.observe(messagesTopRef.current);
    topObserverRef.current = observer;
    return () => observer.disconnect();
  }, [activeConvId, hasMoreMessages, isLoadingMore, localMessages.length]);

  // Load pinned messages
  const loadPinned = useCallback((convId: number) => {
    apiRequest(`conversations/${convId}/pinned`)
      .then((msgs: ChatMessage[]) => setPinnedMessages(msgs))
      .catch(() => {});
  }, []);

  // Load starred messages
  const loadStarred = useCallback((convId: number) => {
    apiRequest(`conversations/${convId}/starred`)
      .then((msgs: ChatMessage[]) => setStarredMessages(msgs))
      .catch(() => {});
  }, []);

  // Mark as read + join socket room when entering conversation
  useEffect(() => {
    const socket = getSocket();
    if (!activeConvId) return;

    socket?.emit("join_conversation", { conversationId: activeConvId });
    markReadMutation.mutateAsync({ conversationId: activeConvId }).catch(() => {});
    socket?.emit("mark_read", { conversationId: activeConvId });
    queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });

    loadPinned(activeConvId);

    // Query online status of other user
    if (otherUserId) {
      socket?.emit("get_presence", { userIds: [otherUserId] }, (res: Record<number, boolean>) => {
        if (res[otherUserId]) setOnlineUsers(prev => new Set([...prev, otherUserId]));
      });
    }

    return () => {
      socket?.emit("leave_conversation", { conversationId: activeConvId });
    };
  }, [activeConvId]);

  // Retry offline queue when reconnected
  useEffect(() => {
    if (isConnected && offlineQueue.length > 0) {
      const queue = [...offlineQueue];
      setOfflineQueue([]);
      queue.forEach(item => {
        const body: any = { clientId: item.clientId };
        if (item.text) body.text = item.text;
        if (item.mediaUrl) body.mediaUrl = item.mediaUrl;
        if (item.mediaType) body.mediaType = item.mediaType;
        if (item.replyToId) body.replyToId = item.replyToId;
        apiRequest(`conversations/${item.conversationId}/messages`, { method: "POST", body: JSON.stringify(body) })
          .then((msg: ChatMessage) => {
            setLocalMessages(prev => {
              const filtered = prev.filter(m => m.clientId !== item.clientId);
              return [...filtered, msg];
            });
            queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
          })
          .catch(() => {});
      });
    }
  }, [isConnected]);

  // Socket event listeners
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);

    const onNewMessage = (msg: ChatMessage) => {
      if (msg.conversationId === activeConvId) {
        setLocalMessages(prev => {
          if (prev.some(m => m.id === msg.id)) return prev;
          // Replace optimistic if clientId matches
          if (msg.clientId && prev.some(m => m.clientId === msg.clientId)) {
            return prev.map(m => m.clientId === msg.clientId ? msg : m);
          }
          return [...prev, msg];
        });
        socket.emit("mark_read", { conversationId: activeConvId });
        markReadMutation.mutateAsync({ conversationId: activeConvId! }).catch(() => {});
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
      }
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
    };

    const onMessageEdited = (msg: ChatMessage) => {
      setLocalMessages(prev => prev.map(m => m.id === msg.id ? msg : m));
    };

    const onMessageDeleted = (msg: ChatMessage) => {
      setLocalMessages(prev => prev.map(m => m.id === msg.id ? { ...m, isDeleted: true, text: null, mediaUrl: null } : m));
    };

    const onMessageReaction = (msg: ChatMessage) => {
      setLocalMessages(prev => prev.map(m => m.id === msg.id ? { ...m, reactions: msg.reactions } : m));
    };

    const onMessagePinned = (msg: ChatMessage) => {
      setLocalMessages(prev => prev.map(m => m.id === msg.id ? { ...m, isPinned: msg.isPinned } : m));
      if (activeConvId) loadPinned(activeConvId);
    };

    const onTyping = (data: { userId: number; conversationId: number; isVoice?: boolean }) => {
      if (data.conversationId === activeConvId && data.userId !== user?.id) {
        setOtherTyping(true);
        setOtherTypingVoice(!!data.isVoice);
      }
    };

    const onStopTyping = (data: { conversationId: number }) => {
      if (data.conversationId === activeConvId) {
        setOtherTyping(false);
        setOtherTypingVoice(false);
      }
    };

    const onMessageRead = (data: { conversationId: number }) => {
      if (data.conversationId === activeConvId) {
        setLocalMessages(prev => prev.map(m => ({ ...m, isRead: true })));
      }
    };

    const onUserOnline = (data: { userId: number }) => {
      setOnlineUsers(prev => new Set([...prev, data.userId]));
    };

    const onUserOffline = (data: { userId: number; lastSeen: string }) => {
      setOnlineUsers(prev => { const s = new Set(prev); s.delete(data.userId); return s; });
      setLastSeen(prev => ({ ...prev, [data.userId]: data.lastSeen }));
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("new_message", onNewMessage);
    socket.on("message_edited", onMessageEdited);
    socket.on("message_deleted", onMessageDeleted);
    socket.on("message_reaction", onMessageReaction);
    socket.on("message_pinned", onMessagePinned);
    socket.on("typing", onTyping);
    socket.on("stop_typing", onStopTyping);
    socket.on("message_read", onMessageRead);
    socket.on("user_online", onUserOnline);
    socket.on("user_offline", onUserOffline);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("new_message", onNewMessage);
      socket.off("message_edited", onMessageEdited);
      socket.off("message_deleted", onMessageDeleted);
      socket.off("message_reaction", onMessageReaction);
      socket.off("message_pinned", onMessagePinned);
      socket.off("typing", onTyping);
      socket.off("stop_typing", onStopTyping);
      socket.off("message_read", onMessageRead);
      socket.off("user_online", onUserOnline);
      socket.off("user_offline", onUserOffline);
    };
  }, [activeConvId, user?.id]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (localMessages.length) {
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  }, [localMessages.length]);

  // Typing indicator
  const handleTypingStart = useCallback(() => {
    const socket = getSocket();
    if (!socket || !activeConvId) return;
    if (!isTyping) {
      setIsTyping(true);
      socket.emit("typing", { conversationId: activeConvId, isVoice: false });
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      socket.emit("stop_typing", { conversationId: activeConvId });
    }, 1500);
  }, [activeConvId, isTyping]);

  const handleTypingStop = useCallback(() => {
    const socket = getSocket();
    if (!socket || !activeConvId) return;
    setIsTyping(false);
    socket.emit("stop_typing", { conversationId: activeConvId });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, [activeConvId]);

  const handleInputChange = (val: string) => {
    setMessageText(val);
    if (val) handleTypingStart();
    else handleTypingStop();
  };

  // Send message
  const handleSend = useCallback(async (opts?: { mediaUrl?: string; mediaType?: string }) => {
    if (!activeConvId) return;
    const text = messageText.trim();
    if (!text && !opts?.mediaUrl) return;

    setMessageText("");
    setReplyTo(null);
    handleTypingStop();

    const clientId = generateClientId();

    // Optimistic message
    const optimistic: ChatMessage = {
      id: Date.now(),
      conversationId: activeConvId,
      senderId: user!.id,
      text: text || null,
      mediaUrl: opts?.mediaUrl ?? null,
      mediaType: opts?.mediaType ?? null,
      isRead: false,
      isEdited: false,
      isDeleted: false,
      reactions: {},
      isPinned: false,
      starredBy: [],
      clientId,
      replyToId: replyTo?.id ?? null,
      replyTo: replyTo ? {
        id: replyTo.id,
        senderId: replyTo.senderId,
        text: replyTo.text,
        mediaType: replyTo.mediaType,
      } : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: "sending",
    };
    setLocalMessages(prev => [...prev, optimistic]);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);

    const body: any = { clientId };
    if (text) body.text = text;
    if (opts?.mediaUrl) body.mediaUrl = opts.mediaUrl;
    if (opts?.mediaType) body.mediaType = opts.mediaType;
    if (replyTo?.id) body.replyToId = replyTo.id;

    try {
      const msg: ChatMessage = await apiRequest(`conversations/${activeConvId}/messages`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setLocalMessages(prev => prev.map(m => m.clientId === clientId ? msg : m));
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
    } catch {
      if (!isConnected) {
        // Queue for offline retry
        setOfflineQueue(prev => [...prev, { clientId, conversationId: activeConvId, text: text || undefined, ...opts, replyToId: replyTo?.id }]);
        setLocalMessages(prev => prev.map(m => m.clientId === clientId ? { ...m, status: "failed" } : m));
      } else {
        setLocalMessages(prev => prev.map(m => m.clientId === clientId ? { ...m, status: "failed" } : m));
      }
    }
  }, [activeConvId, messageText, replyTo, user, isConnected, handleTypingStop]);

  // Edit message
  const handleEditSave = useCallback(async (text: string) => {
    if (!editingMsg) return;
    const oldText = editingMsg.text;
    setEditingMsg(null);
    setLocalMessages(prev => prev.map(m => m.id === editingMsg.id ? { ...m, text, isEdited: true } : m));
    try {
      await apiRequest(`messages/${editingMsg.id}`, { method: "PATCH", body: JSON.stringify({ text }) });
    } catch {
      setLocalMessages(prev => prev.map(m => m.id === editingMsg.id ? { ...m, text: oldText, isEdited: false } : m));
    }
  }, [editingMsg]);

  // Delete message
  const handleDelete = useCallback(async (msgId: number) => {
    setLocalMessages(prev => prev.map(m => m.id === msgId ? { ...m, isDeleted: true, text: null, mediaUrl: null } : m));
    await apiRequest(`messages/${msgId}`, { method: "DELETE" }).catch(() => {});
  }, []);

  // React to message
  const handleReact = useCallback(async (msgId: number, emoji: string) => {
    const meId = user!.id;
    setLocalMessages(prev => prev.map(m => {
      if (m.id !== msgId) return m;
      const reactions = { ...m.reactions };
      const users = reactions[emoji] ?? [];
      if (users.includes(meId)) {
        reactions[emoji] = users.filter(id => id !== meId);
        if (reactions[emoji].length === 0) delete reactions[emoji];
      } else {
        reactions[emoji] = [...users, meId];
      }
      return { ...m, reactions };
    }));
    await apiRequest(`messages/${msgId}/react`, { method: "POST", body: JSON.stringify({ emoji }) }).catch(() => {});
  }, [user]);

  // Pin message
  const handlePin = useCallback(async (msgId: number) => {
    setLocalMessages(prev => prev.map(m => m.id === msgId ? { ...m, isPinned: !m.isPinned } : m));
    await apiRequest(`messages/${msgId}/pin`, { method: "POST" }).catch(() => {});
    if (activeConvId) loadPinned(activeConvId);
  }, [activeConvId, loadPinned]);

  // Star message
  const handleStar = useCallback(async (msgId: number) => {
    const meId = user!.id;
    setLocalMessages(prev => prev.map(m => {
      if (m.id !== msgId) return m;
      const starredBy = m.starredBy.includes(meId)
        ? m.starredBy.filter(id => id !== meId)
        : [...m.starredBy, meId];
      return { ...m, starredBy };
    }));
    await apiRequest(`messages/${msgId}/star`, { method: "POST" }).catch(() => {});
    if (activeConvId && showStarred) loadStarred(activeConvId);
  }, [user, activeConvId, showStarred, loadStarred]);

  // Search messages
  useEffect(() => {
    if (!activeConvId || !searchQuery.trim() || searchQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    const timer = setTimeout(() => {
      apiRequest(`conversations/${activeConvId}/search?q=${encodeURIComponent(searchQuery)}`)
        .then((results: ChatMessage[]) => setSearchResults(results))
        .catch(() => {})
        .finally(() => setIsSearching(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, activeConvId]);

  // Archive / mute
  const handleArchive = useCallback(async (convId: number, isArchived: boolean) => {
    await apiRequest(`conversations/${convId}`, {
      method: "PATCH",
      body: JSON.stringify({ action: isArchived ? "unarchive" : "archive" }),
    }).catch(() => {});
    queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
  }, [queryClient]);

  const handleMute = useCallback(async (convId: number, isMuted: boolean) => {
    await apiRequest(`conversations/${convId}`, {
      method: "PATCH",
      body: JSON.stringify({ action: isMuted ? "unmute" : "mute" }),
    }).catch(() => {});
    queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
  }, [queryClient]);

  // New conversation
  const handleNewConv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConvUsername.trim()) return;
    try {
      const conv = await createConvMutation.mutateAsync({ data: { username: newConvUsername.trim() } });
      queryClient.invalidateQueries({ queryKey: getGetConversationsQueryKey() });
      setNewConvOpen(false);
      setNewConvUsername("");
      setActiveConvId(conv.id);
    } catch (err: any) {
      alert(err?.message || "User not found");
    }
  };

  const handleSelectConv = (convId: number) => {
    setActiveConvId(convId);
    setOtherTyping(false);
    setReplyTo(null);
    setEditingMsg(null);
    setSearchMode(false);
    setSearchQuery("");
    setShowPinned(false);
    setShowStarred(false);
  };

  // Index of last message sent by me
  const lastMineIdx = useMemo(() => {
    for (let i = localMessages.length - 1; i >= 0; i--) {
      if (localMessages[i].senderId === user?.id) return i;
    }
    return -1;
  }, [localMessages, user?.id]);

  const otherStatusText = useMemo(() => {
    if (otherTyping) return otherTypingVoice ? "Recording voice..." : "typing...";
    if (isOtherOnline) return "Active now";
    if (otherUserId && lastSeen[otherUserId]) {
      const d = safeDate(lastSeen[otherUserId]);
      return d ? `Last seen ${formatDistanceToNow(d, { addSuffix: true })}` : null;
    }
    return null;
  }, [otherTyping, otherTypingVoice, isOtherOnline, otherUserId, lastSeen]);

  return (
    <div className="flex h-[calc(100dvh-4rem)] md:h-[100dvh] bg-background overflow-hidden">
      {/* Sidebar: conversations list */}
      <div className={cn(
        "w-full md:w-[360px] border-r border-border flex flex-col bg-card",
        activeConvId ? "hidden md:flex" : "flex"
      )}>
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between shrink-0">
          <h2 className="font-semibold text-lg">{user?.username}</h2>
          <div className="flex gap-1">
            {!isConnected && (
              <div className="flex items-center gap-1 text-xs text-destructive bg-destructive/10 rounded-full px-2 py-1">
                <WifiOff className="w-3 h-3" /> Offline
              </div>
            )}
            <Button variant="ghost" size="icon" onClick={() => setNewConvOpen(true)} className="rounded-full">
              <PencilLine className="w-5 h-5" />
            </Button>
          </div>
        </div>

        {/* New conversation */}
        {newConvOpen && (
          <div className="p-4 border-b border-border bg-secondary/30 shrink-0">
            <form onSubmit={handleNewConv} className="flex gap-2">
              <Input
                autoFocus
                placeholder="Search username..."
                value={newConvUsername}
                onChange={e => setNewConvUsername(e.target.value)}
                className="flex-1 h-9 text-sm"
              />
              <Button type="submit" size="sm" disabled={createConvMutation.isPending}>
                {createConvMutation.isPending ? "..." : "Chat"}
              </Button>
              <Button type="button" size="sm" variant="ghost"
                onClick={() => { setNewConvOpen(false); setNewConvUsername(""); }}>
                ✕
              </Button>
            </form>
          </div>
        )}

        <ScrollArea className="flex-1">
          {conversations?.length === 0 && (
            <div className="text-center py-12 text-muted-foreground text-sm px-4">
              No conversations yet. Start one with the pencil icon above.
            </div>
          )}
          {(conversations as any[])?.map((conv: any) => (
            <div
              key={conv.id}
              className={cn(
                "flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-secondary/60 transition-colors group relative",
                activeConvId === conv.id && "bg-secondary",
                conv.isArchived && "opacity-60"
              )}
              onClick={() => handleSelectConv(conv.id)}
            >
              {/* Online indicator */}
              <div className="relative shrink-0">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={conv.otherUser.avatarUrl || undefined} />
                  <AvatarFallback className="text-base font-semibold">
                    {conv.otherUser.username[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {onlineUsers.has(conv.otherUser.id) && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-card" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className={cn("text-sm truncate", conv.unreadCount > 0 ? "font-bold" : "font-semibold")}>
                    {conv.otherUser.fullName || conv.otherUser.username}
                  </span>
                  <div className="flex items-center gap-1">
                    {conv.isMuted && <BellOff className="w-3 h-3 text-muted-foreground" />}
                    {conv.lastMessageAt && (
                      <span className="text-[11px] text-muted-foreground shrink-0 ml-1">
                        {formatConvTime(conv.lastMessageAt)}
                      </span>
                    )}
                  </div>
                </div>
                <div className={cn("text-xs truncate", conv.unreadCount > 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  {conv.lastMessage || "Start a conversation"}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                {conv.unreadCount > 0 && (
                  <div className="w-5 h-5 bg-primary rounded-full flex items-center justify-center shrink-0">
                    <span className="text-[9px] text-primary-foreground font-bold">
                      {conv.unreadCount > 9 ? "9+" : conv.unreadCount}
                    </span>
                  </div>
                )}
              </div>

              {/* Quick actions on hover */}
              <div className="absolute right-2 top-1/2 -translate-y-1/2 hidden group-hover:flex gap-1 bg-card shadow-sm rounded-full px-1.5 py-1 border border-border">
                <button
                  onClick={e => { e.stopPropagation(); handleArchive(conv.id, conv.isArchived); }}
                  className="p-1 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground"
                  title={conv.isArchived ? "Unarchive" : "Archive"}
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); handleMute(conv.id, conv.isMuted); }}
                  className="p-1 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground"
                  title={conv.isMuted ? "Unmute" : "Mute"}
                >
                  {conv.isMuted ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          ))}
        </ScrollArea>
      </div>

      {/* Chat area */}
      <div className={cn(
        "flex-1 flex flex-col overflow-hidden",
        !activeConvId ? "hidden md:flex items-center justify-center bg-secondary/20" : "flex"
      )}>
        {!activeConvId ? (
          <div className="text-center text-muted-foreground px-4">
            <div className="w-20 h-20 rounded-full border-2 border-foreground flex items-center justify-center mx-auto mb-5">
              <MessageCircle className="w-10 h-10" />
            </div>
            <h3 className="text-xl font-semibold mb-2 text-foreground">Your Messages</h3>
            <p className="text-sm mb-4">Send private messages to friends.</p>
            <Button onClick={() => setNewConvOpen(true)} size="sm">Send message</Button>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div className="px-4 py-3 border-b border-border flex items-center gap-3 bg-card shrink-0">
              <Button variant="ghost" size="icon" className="md:hidden rounded-full" onClick={() => setActiveConvId(null)}>
                <ArrowLeft className="w-5 h-5" />
              </Button>

              <Avatar
                className="h-9 w-9 cursor-pointer relative"
                onClick={() => activeConv && setLocation(`/profile/${(activeConv as any).otherUser.username}`)}
              >
                <AvatarImage src={(activeConv as any)?.otherUser.avatarUrl || undefined} />
                <AvatarFallback>{(activeConv as any)?.otherUser.username[0]?.toUpperCase()}</AvatarFallback>
                {isOtherOnline && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-card" />
                )}
              </Avatar>

              <div className="flex-1 min-w-0 cursor-pointer"
                onClick={() => activeConv && setLocation(`/profile/${(activeConv as any).otherUser.username}`)}>
                <div className="font-semibold text-sm leading-tight">{(activeConv as any)?.otherUser.username}</div>
                {otherStatusText && (
                  <div className={cn(
                    "text-xs",
                    otherTyping ? "text-primary" : isOtherOnline ? "text-green-500" : "text-muted-foreground"
                  )}>
                    {otherStatusText}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1">
                {/* Search toggle */}
                <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setSearchMode(v => !v)}>
                  <Search className="w-4 h-4" />
                </Button>
                {/* Starred */}
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("rounded-full", showStarred && "text-yellow-500")}
                  onClick={() => {
                    setShowStarred(v => !v);
                    if (!showStarred && activeConvId) loadStarred(activeConvId);
                    setShowPinned(false);
                  }}
                >
                  <Star className={cn("w-4 h-4", showStarred && "fill-yellow-500")} />
                </Button>
                {/* Pinned */}
                {pinnedMessages.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("rounded-full", showPinned && "text-primary")}
                    onClick={() => { setShowPinned(v => !v); setShowStarred(false); }}
                  >
                    <Pin className={cn("w-4 h-4", showPinned && "fill-primary")} />
                  </Button>
                )}
              </div>
            </div>

            {/* Search bar */}
            {searchMode && (
              <div className="px-4 py-2 border-b border-border bg-card shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    autoFocus
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search in conversation..."
                    className="pl-9 pr-9 h-9 rounded-full text-sm"
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2">
                      <X className="w-4 h-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
                {isSearching && <p className="text-xs text-muted-foreground mt-1 ml-1">Searching...</p>}
                {!isSearching && searchQuery.length >= 2 && (
                  <p className="text-xs text-muted-foreground mt-1 ml-1">{searchResults.length} result{searchResults.length !== 1 ? "s" : ""}</p>
                )}
              </div>
            )}

            {/* Pinned messages panel */}
            {showPinned && (
              <div className="border-b border-border bg-secondary/30 px-4 py-3 shrink-0">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-primary flex items-center gap-1">
                    <Pin className="w-3 h-3" /> Pinned Messages
                  </h4>
                </div>
                <div className="space-y-1 max-h-[120px] overflow-y-auto">
                  {pinnedMessages.map(m => (
                    <div key={m.id} className="text-xs text-muted-foreground truncate py-1 border-b border-border/50 last:border-0">
                      {m.text ?? (m.mediaType ? `[${m.mediaType}]` : "")}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Starred messages panel */}
            {showStarred && (
              <div className="border-b border-border bg-yellow-500/5 px-4 py-3 shrink-0">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-yellow-600 flex items-center gap-1">
                    <Star className="w-3 h-3 fill-yellow-500 text-yellow-500" /> Starred Messages
                  </h4>
                </div>
                <div className="space-y-1 max-h-[120px] overflow-y-auto">
                  {starredMessages.length === 0 && (
                    <p className="text-xs text-muted-foreground">No starred messages yet</p>
                  )}
                  {starredMessages.map(m => (
                    <div key={m.id} className="text-xs text-muted-foreground truncate py-1 border-b border-border/50 last:border-0">
                      {m.text ?? (m.mediaType ? `[${m.mediaType}]` : "")}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Search results mode */}
            {searchMode && searchResults.length > 0 ? (
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
                <p className="text-xs text-muted-foreground font-medium mb-3">Search results</p>
                {searchResults.map(msg => (
                  <div key={msg.id} className="bg-secondary/50 rounded-xl px-4 py-3">
                    <div className="text-[10px] text-muted-foreground mb-1">
                      {msg.senderId === user?.id ? "You" : (activeConv as any)?.otherUser?.username}
                      {" · "}{safeDate(msg.createdAt) ? format(safeDate(msg.createdAt)!, "MMM d, h:mm a") : ""}
                    </div>
                    <p className="text-sm">{msg.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              /* Normal messages list */
              <div className="flex-1 overflow-y-auto px-4 py-4">
                {/* Load more sentinel */}
                <div ref={messagesTopRef} className="h-4">
                  {isLoadingMore && (
                    <div className="text-center py-2 text-xs text-muted-foreground">Loading older messages...</div>
                  )}
                </div>

                {localMessages.length === 0 && !isLoadingMore && (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm">
                    <Avatar className="h-16 w-16 mb-3">
                      <AvatarImage src={(activeConv as any)?.otherUser?.avatarUrl || undefined} />
                      <AvatarFallback className="text-xl">
                        {(activeConv as any)?.otherUser?.username[0]?.toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <p className="font-semibold text-foreground">{(activeConv as any)?.otherUser?.username}</p>
                    <p className="text-xs mt-1">Say hi! 👋</p>
                  </div>
                )}

                <div className="space-y-0">
                  {localMessages.map((msg, idx) => {
                    const isMe = msg.senderId === user?.id;
                    const prevMsg = idx > 0 ? localMessages[idx - 1] : null;
                    const nextMsg = idx < localMessages.length - 1 ? localMessages[idx + 1] : null;
                    const showAvatar = !isMe && (!prevMsg || prevMsg.senderId !== msg.senderId);
                    const isGroupEnd = !nextMsg || nextMsg.senderId !== msg.senderId;
                    const isLastMine = idx === lastMineIdx;

                    // Date separator
                    const msgDate = safeDate(msg.createdAt);
                    const prevMsgDate = prevMsg ? safeDate(prevMsg.createdAt) : null;
                    const showDate = msgDate && (
                      !prevMsgDate ||
                      msgDate.toDateString() !== prevMsgDate.toDateString()
                    );

                    return (
                      <div key={msg.clientId ?? msg.id}>
                        {showDate && msgDate && (
                          <div className="flex items-center gap-3 my-4">
                            <div className="flex-1 h-px bg-border" />
                            <span className="text-[11px] text-muted-foreground">
                              {isToday(msgDate)
                                ? "Today"
                                : isYesterday(msgDate)
                                ? "Yesterday"
                                : format(msgDate, "MMMM d, yyyy")}
                            </span>
                            <div className="flex-1 h-px bg-border" />
                          </div>
                        )}
                        <MessageBubble
                          msg={msg}
                          isMe={isMe}
                          isLast={idx === localMessages.length - 1}
                          isLastMine={isLastMine}
                          showAvatar={showAvatar}
                          isGroupEnd={isGroupEnd}
                          otherUserAvatarUrl={(activeConv as any)?.otherUser?.avatarUrl || undefined}
                          otherUserUsername={(activeConv as any)?.otherUser?.username ?? ""}
                          myId={user!.id}
                          onReact={handleReact}
                          onReply={setReplyTo}
                          onEdit={setEditingMsg}
                          onDelete={handleDelete}
                          onPin={handlePin}
                          onStar={handleStar}
                          onForward={() => {}}
                        />
                      </div>
                    );
                  })}

                  {/* Typing indicator */}
                  {otherTyping && (
                    <div className="flex items-end gap-2 justify-start mb-3">
                      <div className="w-7 shrink-0">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={(activeConv as any)?.otherUser?.avatarUrl || undefined} />
                          <AvatarFallback className="text-xs">
                            {(activeConv as any)?.otherUser?.username[0]?.toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      </div>
                      <div className="bg-secondary rounded-[22px] rounded-bl-[22px] px-4 py-3 flex gap-1 items-center">
                        {otherTypingVoice ? (
                          <span className="text-xs text-muted-foreground">Recording voice...</span>
                        ) : (
                          <>
                            <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:0ms]" />
                            <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:150ms]" />
                            <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce [animation-delay:300ms]" />
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div ref={messagesEndRef} />
              </div>
            )}

            {/* Message input */}
            <MessageInput
              value={messageText}
              onChange={handleInputChange}
              onSend={handleSend}
              onTypingStart={handleTypingStart}
              onTypingStop={handleTypingStop}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              editingMsg={editingMsg}
              onCancelEdit={() => setEditingMsg(null)}
              onEditSave={handleEditSave}
              otherUserUsername={(activeConv as any)?.otherUser?.username ?? ""}
              myId={user?.id ?? 0}
            />
          </>
        )}
      </div>
    </div>
  );
}
