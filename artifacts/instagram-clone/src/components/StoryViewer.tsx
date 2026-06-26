import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, MoreHorizontal, Volume2, VolumeX, Send, Smile, ChevronLeft, ChevronRight, Eye, Trash2, Share2, BookmarkPlus, Music } from "lucide-react";
import { useViewStory, useReactToStory, useDeleteStory, useCreatePost, useGetStoriesFeed } from "@workspace/api-client-react";
import type { UserStories, UserSummary } from "@workspace/api-client-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatDistanceToNow } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { CreateHighlightModal } from "@/components/CreateHighlightModal";

interface StoryViewerProps {
  userStories: UserStories[];
  initialUserIndex: number;
  onClose: () => void;
}

const STORY_DURATION = 5000;
const QUICK_EMOJIS = ["❤️", "🔥", "😍", "👏", "😮"];
const BG_GRADIENTS = [
  "from-rose-500 via-fuchsia-600 to-indigo-700",
  "from-amber-400 via-orange-500 to-rose-600",
  "from-blue-500 via-cyan-500 to-teal-500",
  "from-violet-600 via-purple-600 to-indigo-700",
  "from-emerald-400 via-teal-500 to-cyan-600",
];

export function StoryViewer({ userStories, initialUserIndex, onClose }: StoryViewerProps) {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [userIdx, setUserIdx] = useState(initialUserIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reply, setReply] = useState("");
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState<UserSummary[]>([]);
  const [showMenu, setShowMenu] = useState(false);
  const [showSharePost, setShowSharePost] = useState(false);
  const [showHighlight, setShowHighlight] = useState(false);
  const emojiIdRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const { toast } = useToast();

  const viewMutation = useViewStory();
  const reactMutation = useReactToStory();
  const deleteMutation = useDeleteStory();
  const createPostMutation = useCreatePost();

  const currentUser = userStories[userIdx];
  const currentStory = currentUser?.stories[storyIdx];
  const isOwnStory = currentStory?.author.id === me?.id;

  // Mark as viewed
  useEffect(() => {
    if (currentStory && !currentStory.isViewed) {
      viewMutation.mutate({ storyId: currentStory.id });
    }
  }, [currentStory?.id]);

  // Music playback
  useEffect(() => {
    musicRef.current?.pause();
    if (currentStory?.musicUrl && !muted) {
      const audio = new Audio(currentStory.musicUrl);
      audio.volume = 0.3;
      audio.loop = true;
      audio.play().catch(() => {});
      musicRef.current = audio;
    } else {
      musicRef.current = null;
    }
    return () => { musicRef.current?.pause(); };
  }, [currentStory?.id, muted]);

  // Mute/unmute video
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  const goToNextStory = useCallback(() => {
    if (!currentUser) return;
    if (storyIdx < currentUser.stories.length - 1) {
      setStoryIdx(s => s + 1); setProgress(0);
    } else if (userIdx < userStories.length - 1) {
      setUserIdx(u => u + 1); setStoryIdx(0); setProgress(0);
    } else { onClose(); }
  }, [storyIdx, userIdx, currentUser, userStories.length, onClose]);

  const goToPrevStory = useCallback(() => {
    if (storyIdx > 0) { setStoryIdx(s => s - 1); setProgress(0); }
    else if (userIdx > 0) { setUserIdx(u => u - 1); setStoryIdx(0); setProgress(0); }
  }, [storyIdx, userIdx]);

  // Auto-advance
  useEffect(() => {
    if (paused || currentStory?.mediaType === "video") return;
    const iv = setInterval(() => {
      setProgress(p => {
        if (p >= 100) { goToNextStory(); return 0; }
        return p + 100 / (STORY_DURATION / 100);
      });
    }, 100);
    return () => clearInterval(iv);
  }, [paused, goToNextStory, currentStory?.mediaType, storyIdx, userIdx]);

  useEffect(() => { setProgress(0); }, [storyIdx, userIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") goToNextStory();
      if (e.key === "ArrowLeft") goToPrevStory();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, goToNextStory, goToPrevStory]);

  const sendFloatingEmoji = (emoji: string) => {
    const id = emojiIdRef.current++;
    setFloatingEmojis(prev => [...prev, { id, emoji, x: 60 + Math.random() * 200 }]);
    setTimeout(() => setFloatingEmojis(prev => prev.filter(e => e.id !== id)), 2200);
    if (currentStory) reactMutation.mutate({ storyId: currentStory.id, data: { emoji } });
  };

  const handleReply = () => {
    if (!reply.trim()) return;
    toast({ title: "Reply sent!", description: `Sent to ${currentUser.user.username}` });
    setReply("");
  };

  const fetchViewers = async () => {
    if (!currentStory) return;
    try {
      const res = await fetch(`/api/stories/${currentStory.id}/viewers`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("pixlr_token")}` }
      });
      setViewers(await res.json());
    } catch { setViewers([]); }
    setShowViewers(true);
    setPaused(true);
  };

  const handleDelete = async () => {
    if (!currentStory) return;
    setShowMenu(false);
    try {
      await deleteMutation.mutateAsync({ storyId: currentStory.id });
      queryClient.invalidateQueries({ queryKey: ["/api/stories/feed"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stories/mine"] });
      toast({ title: "Story deleted" });
      goToNextStory();
    } catch { toast({ title: "Failed to delete", variant: "destructive" }); }
  };

  const handleShareAsPost = async () => {
    if (!currentStory) return;
    setShowSharePost(false);
    try {
      await createPostMutation.mutateAsync({ data: { mediaUrl: currentStory.mediaUrl, mediaType: currentStory.mediaType, caption: currentStory.caption ?? "" } });
      queryClient.invalidateQueries({ queryKey: ["/api/posts/feed"] });
      toast({ title: "Shared as post! 🎉" });
    } catch { toast({ title: "Failed to share", variant: "destructive" }); }
  };

  const bgGradient = BG_GRADIENTS[userIdx % BG_GRADIENTS.length];
  const timeAgo = currentStory ? formatDistanceToNow(new Date(currentStory.createdAt), { addSuffix: true }) : "";

  if (!currentUser || !currentStory) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      <div className="relative w-full max-w-[420px] h-[100dvh] md:h-[90vh] md:max-h-[900px] overflow-hidden md:rounded-[32px] shadow-2xl"
        onClick={e => e.stopPropagation()}>

        {/* Background */}
        <motion.div key={`bg-${userIdx}-${storyIdx}`} initial={{ opacity: 0, scale: 1.05 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}
          className={`absolute inset-0 bg-gradient-to-br ${bgGradient}`} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.07),transparent_55%)]" />

        {/* Media */}
        {currentStory.mediaUrl && (
          <div className="absolute inset-0 z-[1]">
            {currentStory.mediaType === "video" ? (
              <video ref={videoRef} key={currentStory.id} src={currentStory.mediaUrl} autoPlay playsInline muted={muted}
                className="w-full h-full object-cover"
                onTimeUpdate={e => { const el = e.currentTarget; if (el.duration) setProgress((el.currentTime / el.duration) * 100); }}
                onEnded={goToNextStory} />
            ) : (
              <img key={currentStory.id} src={currentStory.mediaUrl} alt="Story" className="w-full h-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/60" />
          </div>
        )}

        {/* Text caption overlay */}
        {currentStory.caption && (
          <div className="absolute inset-0 z-[5] flex items-center justify-center pointer-events-none px-6">
            <p className="text-2xl font-black text-center leading-tight max-w-xs break-words drop-shadow-lg"
              style={{ color: currentStory.textColor ?? "white", textShadow: "0 2px 12px rgba(0,0,0,0.9)" }}>
              {currentStory.caption}
            </p>
          </div>
        )}

        {/* Progress bars */}
        <div className="absolute top-4 left-3 right-3 z-30 flex gap-[3px]">
          {currentUser.stories.map((_s, i) => (
            <div key={i} className="flex-1 h-[2.5px] bg-white/25 rounded-full overflow-hidden">
              <motion.div className="h-full bg-white rounded-full"
                style={{ width: i < storyIdx ? "100%" : i === storyIdx ? `${progress}%` : "0%" }} />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-9 left-4 right-4 z-30 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar className="h-10 w-10 ring-2 ring-white/80">
              <AvatarImage src={currentUser.user.avatarUrl ?? undefined} />
              <AvatarFallback className="bg-white/20 text-white font-bold">{currentUser.user.username[0].toUpperCase()}</AvatarFallback>
            </Avatar>
            <div>
              <span className="text-white text-[13px] font-bold leading-none">{currentUser.user.username}</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-white/60 text-[10px]">{timeAgo}</span>
                {isOwnStory && (
                  <button onClick={fetchViewers} className="flex items-center gap-0.5 text-white/70 hover:text-white transition-colors">
                    <Eye size={10} />
                    <span className="text-[10px]">{currentStory.viewsCount}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {currentStory.musicTrack && (
              <div className="flex items-center gap-1 bg-black/30 backdrop-blur-md rounded-full px-2 py-1">
                <Music size={10} className="text-white/80" />
                <span className="text-white/80 text-[9px] font-medium max-w-[60px] truncate">{currentStory.musicTrack}</span>
              </div>
            )}
            <button onClick={() => setMuted(!muted)} className="text-white/80 hover:text-white transition-colors">
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button onClick={() => { setShowMenu(!showMenu); setPaused(true); }} className="text-white/80 hover:text-white transition-colors">
              <MoreHorizontal size={18} />
            </button>
            <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Context menu */}
        <AnimatePresence>
          {showMenu && (
            <motion.div initial={{ opacity: 0, scale: 0.9, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: -10 }}
              className="absolute top-[72px] right-4 z-50 bg-zinc-900/95 backdrop-blur-xl border border-white/10 rounded-2xl py-1 shadow-2xl min-w-[160px]">
              <button onClick={() => { setShowSharePost(true); setShowMenu(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-white text-sm hover:bg-white/10 transition-colors">
                <Share2 size={15} /> Share as Post
              </button>
              <button onClick={() => { setShowHighlight(true); setShowMenu(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-white text-sm hover:bg-white/10 transition-colors">
                <BookmarkPlus size={15} /> Add to Highlight
              </button>
              {isOwnStory && (
                <button onClick={handleDelete}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-red-400 text-sm hover:bg-red-500/10 transition-colors border-t border-white/10 mt-1">
                  <Trash2 size={15} /> Delete Story
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Share as post dialog */}
        <AnimatePresence>
          {showSharePost && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/80 flex items-end" onClick={() => { setShowSharePost(false); setPaused(false); }}>
              <motion.div initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ type: "spring", damping: 25 }}
                className="w-full bg-zinc-900 rounded-t-3xl p-6 border-t border-white/10"
                onClick={e => e.stopPropagation()}>
                <h3 className="text-white font-bold text-lg mb-2">Share as Post?</h3>
                <p className="text-white/60 text-sm mb-5">This story will be published as a post on your profile.</p>
                <div className="flex gap-3">
                  <button onClick={() => { setShowSharePost(false); setPaused(false); }}
                    className="flex-1 py-3 bg-white/10 rounded-xl text-white font-semibold">Cancel</button>
                  <button onClick={handleShareAsPost}
                    className="flex-1 py-3 bg-gradient-to-r from-fuchsia-500 to-indigo-500 rounded-xl text-white font-semibold">Share</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Viewers modal */}
        <AnimatePresence>
          {showViewers && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/80 flex items-end" onClick={() => { setShowViewers(false); setPaused(false); }}>
              <motion.div initial={{ y: 200 }} animate={{ y: 0 }} exit={{ y: 200 }} transition={{ type: "spring", damping: 25 }}
                className="w-full bg-zinc-900 rounded-t-3xl p-5 border-t border-white/10 max-h-[70vh] flex flex-col"
                onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Eye size={16} className="text-white" />
                    <span className="text-white font-bold">Viewers ({viewers.length})</span>
                  </div>
                  <button onClick={() => { setShowViewers(false); setPaused(false); }} className="text-white/60 hover:text-white"><X size={20} /></button>
                </div>
                <div className="overflow-y-auto flex-1">
                  {viewers.length === 0 ? (
                    <div className="text-center py-8 text-white/40">No viewers yet</div>
                  ) : viewers.map((viewer) => (
                    <div key={viewer.id} className="flex items-center gap-3 py-2.5">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={viewer.avatarUrl ?? undefined} />
                        <AvatarFallback className="bg-white/20 text-white">{viewer.username[0].toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="text-white text-sm font-semibold">{viewer.username}</div>
                        <div className="text-white/50 text-xs">{viewer.fullName}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Add to Highlight modal */}
        <AnimatePresence>
          {showHighlight && currentStory && (
            <CreateHighlightModal
              storyId={currentStory.id}
              coverUrl={currentStory.mediaUrl}
              onClose={() => { setShowHighlight(false); setPaused(false); }}
            />
          )}
        </AnimatePresence>

        {/* Tap zones */}
        <button className="absolute left-0 top-0 bottom-36 w-[35%] z-20"
          onPointerDown={() => setPaused(true)} onPointerUp={() => { setPaused(false); goToPrevStory(); }} />
        <button className="absolute right-0 top-0 bottom-36 w-[35%] z-20"
          onPointerDown={() => setPaused(true)} onPointerUp={() => { setPaused(false); goToNextStory(); }} />

        {/* Prev/Next arrows */}
        {userIdx > 0 && (
          <button onClick={() => { setUserIdx(u => u - 1); setStoryIdx(0); setProgress(0); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white">
            <ChevronLeft size={20} />
          </button>
        )}
        {userIdx < userStories.length - 1 && (
          <button onClick={() => { setUserIdx(u => u + 1); setStoryIdx(0); setProgress(0); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white">
            <ChevronRight size={20} />
          </button>
        )}

        {/* Floating emojis */}
        <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
          <AnimatePresence>
            {floatingEmojis.map(({ id, emoji, x }) => (
              <motion.span key={id} initial={{ y: 720, x, opacity: 1, scale: 1 }} animate={{ y: 80, opacity: 0, scale: 1.7 }}
                transition={{ duration: 2.2, ease: [0.2, 0.8, 0.4, 1] }} className="absolute text-3xl select-none">{emoji}</motion.span>
            ))}
          </AnimatePresence>
        </div>

        {/* Pause indicator */}
        <AnimatePresence>
          {paused && !showMenu && !showViewers && !showSharePost && !showHighlight && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
              <div className="w-14 h-14 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center gap-1.5">
                <div className="w-1.5 h-5 bg-white rounded-full" />
                <div className="w-1.5 h-5 bg-white rounded-full" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Music player bar */}
        {currentStory.musicTrack && !muted && (
          <div className="absolute bottom-36 left-4 right-4 z-25">
            <div className="bg-black/40 backdrop-blur-xl border border-white/15 rounded-2xl px-4 py-2.5 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-fuchsia-500 to-indigo-500 flex items-center justify-center shrink-0">
                <Music size={14} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-white text-xs font-bold truncate">{currentStory.musicTrack}</div>
                <div className="text-white/60 text-[10px] truncate">{currentStory.musicArtist}</div>
              </div>
              <div className="flex gap-[2px] items-end h-4 shrink-0">
                {[3, 5, 4, 6, 3].map((h, i) => (
                  <motion.div key={i} className="w-[2px] bg-white/70 rounded-full"
                    animate={{ height: [h * 1.5, h * 3, h * 1.5] }} transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.1 }} />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Bottom gradient */}
        <div className="absolute bottom-0 left-0 right-0 h-48 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-10 pointer-events-none" />

        {/* Bottom UI */}
        <div className="absolute bottom-6 left-4 right-4 z-30 flex flex-col gap-2.5">
          <div className="flex items-center justify-center gap-2">
            {QUICK_EMOJIS.map(emoji => (
              <motion.button key={emoji} whileTap={{ scale: 1.5 }} onClick={() => sendFloatingEmoji(emoji)}
                className="w-11 h-11 bg-white/10 backdrop-blur-lg border border-white/20 rounded-full text-xl flex items-center justify-center hover:bg-white/20 transition-colors">
                {emoji}
              </motion.button>
            ))}
          </div>
          {!isOwnStory && (
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-xl border border-white/25 rounded-full px-4 py-2.5">
                <Smile size={15} className="text-white/50 shrink-0" />
                <input value={reply} onChange={e => setReply(e.target.value)} onKeyDown={e => e.key === "Enter" && handleReply()}
                  placeholder={`Reply to ${currentUser.user.username}...`}
                  className="flex-1 bg-transparent text-white text-[13px] placeholder-white/40 outline-none" />
              </div>
              <motion.button whileTap={{ scale: 0.88 }} onClick={handleReply}
                className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-lg shrink-0">
                <Send size={14} className="text-gray-800" />
              </motion.button>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
