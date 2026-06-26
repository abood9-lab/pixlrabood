import { useState } from "react";
import { Link, useLocation } from "wouter";
import { formatDistanceToNow } from "date-fns";
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  Trash2,
  Flag,
  Link2,
  Pencil,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useLikePost,
  useSavePost,
  useDeletePost,
  useUpdatePost,
  useReportPost,
  getGetFeedQueryKey,
} from "@workspace/api-client-react";
import type { Post } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export function PostCard({ post }: { post: Post }) {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();

  const likeMutation = useLikePost();
  const saveMutation = useSavePost();
  const deleteMutation = useDeletePost();
  const updateMutation = useUpdatePost();
  const reportMutation = useReportPost();

  const [isLiked, setIsLiked] = useState(post.isLiked);
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [isSaved, setIsSaved] = useState(post.isSaved);

  const [editOpen, setEditOpen] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption ?? "");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const isOwner = post.author?.id === user?.id;
  const captionLong = (post.caption?.length ?? 0) > 100;

  const handleLike = async () => {
    setIsLiked(!isLiked);
    setLikesCount(isLiked ? likesCount - 1 : likesCount + 1);
    try {
      await likeMutation.mutateAsync({ postId: post.id });
    } catch {
      setIsLiked(isLiked);
      setLikesCount(likesCount);
    }
  };

  const handleDoubleTapLike = () => {
    if (!isLiked) handleLike();
  };

  const handleSave = async () => {
    setIsSaved(!isSaved);
    try {
      await saveMutation.mutateAsync({ postId: post.id });
    } catch {
      setIsSaved(isSaved);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync({ postId: post.id });
      queryClient.invalidateQueries({ queryKey: getGetFeedQueryKey() });
      toast({ title: "Post deleted" });
    } catch {
      toast({ title: "Failed to delete post", variant: "destructive" });
    }
  };

  const handleEditCaption = async () => {
    try {
      await updateMutation.mutateAsync({ postId: post.id, data: { caption: editCaption } });
      queryClient.invalidateQueries({ queryKey: getGetFeedQueryKey() });
      setEditOpen(false);
      toast({ title: "Caption updated" });
    } catch {
      toast({ title: "Failed to update caption", variant: "destructive" });
    }
  };

  const handleReport = async () => {
    try {
      await reportMutation.mutateAsync({ postId: post.id, data: { reason: reportReason } });
      setReportOpen(false);
      toast({ title: "Report submitted", description: "Thanks for keeping the community safe." });
    } catch {
      toast({ title: "Failed to submit report", variant: "destructive" });
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/post/${post.id}`);
    toast({ title: "Link copied!" });
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Post by @${post.author.username}`, url });
      } catch {
        // User cancelled share — do nothing
      }
    } else {
      navigator.clipboard.writeText(url);
      toast({ title: "Link copied!", description: "Post link copied to clipboard." });
    }
  };

  return (
    <>
      <div className="bg-card border-b sm:border border-border sm:rounded-xl overflow-hidden max-w-[470px] mx-auto w-full mb-0 sm:mb-4">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5">
          <Link href={`/profile/${post.author.username}`} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
            <Avatar className="h-9 w-9">
              <AvatarImage src={post.author.avatarUrl || undefined} />
              <AvatarFallback className="text-xs font-bold bg-gradient-to-br from-purple-500 to-pink-500 text-white">
                {post.author.username[0].toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <div className="font-semibold text-sm leading-tight">{post.author.username}</div>
              <div className="text-[11px] text-muted-foreground leading-tight">
                {formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}
              </div>
            </div>
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                <MoreHorizontal className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {isOwner ? (
                <>
                  <DropdownMenuItem
                    className="gap-2 cursor-pointer"
                    onClick={() => { setEditCaption(post.caption ?? ""); setEditOpen(true); }}
                  >
                    <Pencil className="h-4 w-4" /> Edit caption
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" /> Delete post
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem
                  className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                  onClick={() => setReportOpen(true)}
                >
                  <Flag className="h-4 w-4" /> Report post
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="gap-2 cursor-pointer" onClick={handleCopyLink}>
                <Link2 className="h-4 w-4" /> Copy link
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Media */}
        <div
          className="relative bg-black w-full overflow-hidden"
          onDoubleClick={handleDoubleTapLike}
        >
          {post.mediaType === "video" ? (
            <video src={post.mediaUrl} controls className="w-full max-h-[585px] object-contain" />
          ) : (
            <img
              src={post.mediaUrl}
              alt={post.caption || "Post image"}
              className="w-full max-h-[585px] object-contain"
            />
          )}
        </div>

        {/* Actions */}
        <div className="px-3 pt-2.5 pb-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <button
                onClick={handleLike}
                className="hover:scale-110 transition-transform active:scale-90"
              >
                <Heart className={cn("h-6 w-6 transition-colors", isLiked ? "fill-red-500 text-red-500" : "hover:text-muted-foreground")} />
              </button>
              <Link href={`/post/${post.id}`}>
                <MessageCircle className="h-6 w-6 hover:text-muted-foreground transition-colors cursor-pointer" />
              </Link>
              <button onClick={handleShare} className="hover:text-muted-foreground transition-colors">
                <Send className="h-6 w-6" />
              </button>
            </div>
            <button
              onClick={handleSave}
              className="hover:scale-110 transition-transform active:scale-90"
            >
              <Bookmark className={cn("h-6 w-6 transition-colors", isSaved ? "fill-foreground text-foreground" : "hover:text-muted-foreground")} />
            </button>
          </div>

          {likesCount > 0 && (
            <div className="font-semibold text-sm mb-1.5">
              {likesCount.toLocaleString()} {likesCount === 1 ? "like" : "likes"}
            </div>
          )}

          {post.caption && (
            <div className="text-sm mb-1.5 leading-snug">
              <Link href={`/profile/${post.author.username}`} className="font-semibold hover:underline mr-1.5">
                {post.author.username}
              </Link>
              <span className="text-foreground/90">
                {captionLong && !captionExpanded
                  ? `${post.caption.slice(0, 100)}...`
                  : post.caption}
              </span>
              {captionLong && (
                <button
                  onClick={() => setCaptionExpanded(!captionExpanded)}
                  className="ml-1 text-muted-foreground text-xs hover:text-foreground transition-colors"
                >
                  {captionExpanded ? "less" : "more"}
                </button>
              )}
            </div>
          )}

          {post.commentsCount > 0 && (
            <Link href={`/post/${post.id}`} className="text-sm text-muted-foreground hover:text-foreground transition-colors block mb-1">
              View all {post.commentsCount} {post.commentsCount === 1 ? "comment" : "comments"}
            </Link>
          )}
        </div>
      </div>

      {/* Edit Caption Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit caption</DialogTitle>
          </DialogHeader>
          <Textarea
            value={editCaption}
            onChange={(e) => setEditCaption(e.target.value)}
            placeholder="Write a caption..."
            className="min-h-[100px] resize-none"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={handleEditCaption} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete post?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete your post and all its comments. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Report Sheet */}
      <Sheet open={reportOpen} onOpenChange={setReportOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader className="mb-4">
            <SheetTitle>Report post</SheetTitle>
          </SheetHeader>
          <div className="space-y-2">
            {["Spam", "Nudity or sexual activity", "Hate speech or symbols", "Violence or dangerous content", "Bullying or harassment", "Other"].map((reason) => (
              <button
                key={reason}
                onClick={() => setReportReason(reason)}
                className={cn(
                  "w-full text-left px-4 py-3 rounded-xl text-sm transition-colors border",
                  reportReason === reason
                    ? "bg-primary/10 border-primary text-primary font-medium"
                    : "border-border hover:bg-muted"
                )}
              >
                {reason}
              </button>
            ))}
          </div>
          <Button
            className="w-full mt-4"
            disabled={!reportReason || reportMutation.isPending}
            onClick={handleReport}
          >
            {reportMutation.isPending ? "Submitting..." : "Submit report"}
          </Button>
        </SheetContent>
      </Sheet>
    </>
  );
}
