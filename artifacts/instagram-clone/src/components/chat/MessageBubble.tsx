import { useState, useRef, useCallback } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ReactionPicker } from "./ReactionPicker";
import { MediaViewer } from "./MediaViewer";
import {
  Check, CheckCheck, Pencil, Trash2, Pin, Star,
  Reply, Smile, MoreHorizontal, Copy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  text: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  isRead: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  reactions: Record<string, number[]>;
  isPinned: boolean;
  starredBy: number[];
  clientId: string | null;
  replyToId: number | null;
  replyTo: { id: number; senderId: number; text: string | null; mediaType: string | null } | null;
  createdAt: string;
  updatedAt: string;
  // optimistic sending state
  status?: "sending" | "sent" | "failed";
}

interface Props {
  msg: ChatMessage;
  isMe: boolean;
  isLast: boolean;
  isLastMine: boolean;
  showAvatar: boolean;
  isGroupEnd: boolean;
  otherUserAvatarUrl?: string;
  otherUserUsername: string;
  myId: number;
  onReact: (msgId: number, emoji: string) => void;
  onReply: (msg: ChatMessage) => void;
  onEdit: (msg: ChatMessage) => void;
  onDelete: (msgId: number) => void;
  onPin: (msgId: number) => void;
  onStar: (msgId: number) => void;
  onForward: (msg: ChatMessage) => void;
}

function formatMsgFull(dateStr: string) {
  return format(new Date(dateStr), "h:mm a");
}

export function MessageBubble({
  msg, isMe, isLast, isLastMine, showAvatar, isGroupEnd,
  otherUserAvatarUrl, otherUserUsername, myId,
  onReact, onReply, onEdit, onDelete, onPin, onStar, onForward,
}: Props) {
  const [showActions, setShowActions] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [mediaViewer, setMediaViewer] = useState<{ url: string; type: string } | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isStarredByMe = msg.starredBy.includes(myId);

  const handleLongPress = useCallback(() => {
    setShowActions(true);
  }, []);

  const handleTouchStart = () => {
    longPressTimer.current = setTimeout(handleLongPress, 600);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  // Total reaction summary
  const reactionEntries = Object.entries(msg.reactions ?? {}).filter(([, users]) => users.length > 0);

  if (msg.isDeleted) {
    return (
      <div className={cn("flex items-end gap-2 mb-1", isMe ? "justify-end" : "justify-start")}>
        {!isMe && <div className="w-7 shrink-0" />}
        <div className="px-4 py-2 text-xs text-muted-foreground italic bg-secondary/50 rounded-2xl border border-border/50">
          Message deleted
        </div>
      </div>
    );
  }

  return (
    <>
      {mediaViewer && (
        <MediaViewer url={mediaViewer.url} type={mediaViewer.type} onClose={() => setMediaViewer(null)} />
      )}

      {/* Reply context */}
      {msg.replyTo && (
        <div className={cn("flex mb-0.5", isMe ? "justify-end" : "justify-start")}>
          {!isMe && <div className="w-7 shrink-0" />}
          <div className={cn(
            "max-w-[65%] px-3 py-1.5 rounded-xl border-l-2 border-primary bg-secondary/50 ml-2 mr-2 text-xs text-muted-foreground cursor-pointer",
            isMe ? "mr-2" : "ml-9"
          )}>
            <div className="font-medium text-primary text-[10px] mb-0.5">
              {msg.replyTo.senderId === myId ? "You" : otherUserUsername}
            </div>
            {msg.replyTo.text && <p className="truncate">{msg.replyTo.text}</p>}
            {!msg.replyTo.text && msg.replyTo.mediaType && (
              <p className="italic">[{msg.replyTo.mediaType}]</p>
            )}
          </div>
        </div>
      )}

      <div
        className={cn(
          "flex items-end gap-2 group relative",
          isMe ? "justify-end" : "justify-start",
          !isGroupEnd ? "mb-0.5" : "mb-2"
        )}
        onMouseEnter={() => !msg.isDeleted && setShowActions(true)}
        onMouseLeave={() => { setShowActions(false); setShowReactions(false); }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Other user avatar */}
        {!isMe && (
          <div className="w-7 shrink-0">
            {showAvatar && (
              <Avatar className="h-7 w-7">
                <AvatarImage src={otherUserAvatarUrl} />
                <AvatarFallback className="text-xs">{otherUserUsername[0]?.toUpperCase()}</AvatarFallback>
              </Avatar>
            )}
          </div>
        )}

        {/* Message content */}
        <div className={cn("flex flex-col gap-0.5 max-w-[65%]", isMe ? "items-end" : "items-start")}>
          {/* Media */}
          {msg.mediaUrl && !msg.isDeleted && (
            <div
              className="rounded-2xl overflow-hidden max-w-[220px] cursor-pointer"
              onClick={() => setMediaViewer({ url: msg.mediaUrl!, type: msg.mediaType ?? "image" })}
            >
              {msg.mediaType === "video" || msg.mediaType?.startsWith("video/") ? (
                <video
                  src={msg.mediaUrl}
                  className="w-full max-h-[200px] object-cover"
                  onClick={e => { e.stopPropagation(); setMediaViewer({ url: msg.mediaUrl!, type: msg.mediaType ?? "video" }); }}
                />
              ) : msg.mediaType === "voice" || msg.mediaType?.startsWith("audio/") ? (
                <div
                  className={cn(
                    "px-4 py-3 rounded-2xl",
                    isMe ? "bg-primary text-primary-foreground" : "bg-secondary"
                  )}
                  onClick={e => e.stopPropagation()}
                >
                  <audio src={msg.mediaUrl} controls className="h-8 w-48" />
                </div>
              ) : (
                <img src={msg.mediaUrl} alt="media" className="w-full max-h-[200px] object-cover" />
              )}
            </div>
          )}

          {/* Text */}
          {msg.text && !msg.isDeleted && (
            <div
              className={cn(
                "px-4 py-2.5 text-sm leading-relaxed relative",
                isMe
                  ? "bg-primary text-primary-foreground rounded-[22px] rounded-br-[6px]"
                  : "bg-secondary text-foreground rounded-[22px] rounded-bl-[6px]",
                isGroupEnd && isMe && "rounded-br-[22px]",
                isGroupEnd && !isMe && "rounded-bl-[22px]",
                msg.isPinned && "ring-1 ring-primary/40"
              )}
            >
              {msg.isPinned && (
                <Pin className="w-2.5 h-2.5 absolute -top-1 -right-1 text-primary fill-primary" />
              )}
              {msg.text}
              {msg.isEdited && (
                <span className={cn(
                  "text-[9px] ml-1.5 opacity-60",
                  isMe ? "text-primary-foreground" : "text-muted-foreground"
                )}>edited</span>
              )}
            </div>
          )}

          {/* Reactions display */}
          {reactionEntries.length > 0 && (
            <div className={cn("flex flex-wrap gap-1 mt-1", isMe ? "justify-end" : "justify-start")}>
              {reactionEntries.map(([emoji, users]) => (
                <button
                  key={emoji}
                  onClick={() => onReact(msg.id, emoji)}
                  className={cn(
                    "text-xs flex items-center gap-1 px-2 py-0.5 rounded-full border transition-all",
                    users.includes(myId)
                      ? "bg-primary/10 border-primary/40 text-primary"
                      : "bg-secondary border-border hover:border-primary/40"
                  )}
                >
                  {emoji} <span className="text-[10px] font-medium">{users.length}</span>
                </button>
              ))}
            </div>
          )}

          {/* Status for my last message */}
          {isMe && isLastMine && !msg.isDeleted && (
            <div className="flex items-center gap-1 px-1">
              {msg.status === "sending" ? (
                <span className="text-[10px] text-muted-foreground">Sending...</span>
              ) : msg.status === "failed" ? (
                <span className="text-[10px] text-destructive">Failed to send</span>
              ) : (
                <>
                  <span className="text-[10px] text-muted-foreground">{formatMsgFull(msg.createdAt)}</span>
                  {msg.isRead ? (
                    <CheckCheck className="w-3 h-3 text-primary" />
                  ) : (
                    <Check className="w-3 h-3 text-muted-foreground" />
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Hover action bar */}
        {showActions && !msg.isDeleted && (
          <div className={cn(
            "absolute bottom-0 flex items-center gap-0.5 bg-card border border-border shadow-lg rounded-full px-1.5 py-1 z-30",
            isMe ? "right-full mr-2" : "left-full ml-9"
          )}>
            <div className="relative">
              <button
                onClick={() => setShowReactions(v => !v)}
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                title="React"
              >
                <Smile className="w-3.5 h-3.5" />
              </button>
              {showReactions && (
                <ReactionPicker
                  align={isMe ? "right" : "left"}
                  onSelect={emoji => onReact(msg.id, emoji)}
                  onClose={() => setShowReactions(false)}
                />
              )}
            </div>
            <button
              onClick={() => { onReply(msg); setShowActions(false); }}
              className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
              title="Reply"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
            {msg.text && (
              <button
                onClick={() => { navigator.clipboard.writeText(msg.text!); setShowActions(false); }}
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                title="Copy"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => { onStar(msg.id); setShowActions(false); }}
              className={cn(
                "p-1.5 rounded-full hover:bg-secondary transition-colors",
                isStarredByMe ? "text-yellow-500" : "text-muted-foreground hover:text-foreground"
              )}
              title="Star"
            >
              <Star className={cn("w-3.5 h-3.5", isStarredByMe && "fill-yellow-500")} />
            </button>
            <button
              onClick={() => { onPin(msg.id); setShowActions(false); }}
              className={cn(
                "p-1.5 rounded-full hover:bg-secondary transition-colors",
                msg.isPinned ? "text-primary" : "text-muted-foreground hover:text-foreground"
              )}
              title="Pin"
            >
              <Pin className={cn("w-3.5 h-3.5", msg.isPinned && "fill-primary")} />
            </button>
            {isMe && msg.text && !msg.mediaUrl && (
              <button
                onClick={() => { onEdit(msg); setShowActions(false); }}
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                title="Edit"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {isMe && (
              <button
                onClick={() => { onDelete(msg.id); setShowActions(false); }}
                className="p-1.5 rounded-full hover:bg-secondary text-destructive transition-colors"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
