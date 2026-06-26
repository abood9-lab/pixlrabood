import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, MoreHorizontal, Volume2, VolumeX, Send, Smile, ChevronLeft, ChevronRight } from "lucide-react";
import { useViewStory, useReactToStory } from "@workspace/api-client-react";
import type { UserStories } from "@workspace/api-client-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatDistanceToNow } from "date-fns";
import { useToast } from "@/hooks/use-toast";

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
  const [userIdx, setUserIdx] = useState(initialUserIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reply, setReply] = useState("");
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const emojiIdRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const { toast } = useToast();

  const viewMutation = useViewStory();
  const reactMutation = useReactToStory();

  const currentUser = userStories[userIdx];
  const currentStory = currentUser?.stories[storyIdx];

  // Mark story as viewed
  useEffect(() => {
    if (currentStory && !currentStory.isViewed) {
      viewMutation.mutate({ storyId: currentStory.id });
    }
  }, [currentStory?.id]);

  // Mute/unmute video
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  const goToNextStory = useCallback(() => {
    if (!currentUser) return;
    if (storyIdx < currentUser.stories.length - 1) {
      setStoryIdx((s) => s + 1);
      setProgress(0);
    } else if (userIdx < userStories.length - 1) {
      setUserIdx((u) => u + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [storyIdx, userIdx, currentUser, userStories.length, onClose]);

  const goToPrevStory = useCallback(() => {
    if (storyIdx > 0) {
      setStoryIdx((s) => s - 1);
      setProgress(0);
    } else if (userIdx > 0) {
      setUserIdx((u) => u - 1);
      setStoryIdx(0);
      setProgress(0);
    }
  }, [storyIdx, userIdx]);

  // Auto-advance progress
  useEffect(() => {
    if (paused || currentStory?.mediaType === "video") return;
    const iv = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          goToNextStory();
          return 0;
        }
        return p + 100 / (STORY_DURATION / 100);
      });
    }, 100);
    return () => clearInterval(iv);
  }, [paused, goToNextStory, currentStory?.mediaType, storyIdx, userIdx]);

  // Reset progress on story change
  useEffect(() => { setProgress(0); }, [storyIdx, userIdx]);

  // Close on Escape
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
    setFloatingEmojis((prev) => [...prev, { id, emoji, x: 60 + Math.random() * 200 }]);
    setTimeout(() => setFloatingEmojis((prev) => prev.filter((e) => e.id !== id)), 2200);
    if (currentStory) {
      reactMutation.mutate({ storyId: currentStory.id, data: { emoji } });
    }
  };

  const handleReply = () => {
    if (!reply.trim()) return;
    toast({ title: "Reply sent!", description: `Sent to ${currentUser.user.username}` });
    setReply("");
  };

  const bgGradient = BG_GRADIENTS[userIdx % BG_GRADIENTS.length];
  const isVideo = currentStory?.mediaType === "video";
  const timeAgo = currentStory
    ? formatDistanceToNow(new Date(currentStory.createdAt), { addSuffix: true })
    : "";

  if (!currentUser || !currentStory) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[420px] h-[100dvh] md:h-[90vh] md:max-h-[900px] overflow-hidden md:rounded-[32px] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Background gradient */}
        <motion.div
          key={`bg-${userIdx}-${storyIdx}`}
          initial={{ opacity: 0, scale: 1.05 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className={`absolute inset-0 bg-gradient-to-br ${bgGradient}`}
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.07),transparent_55%)]" />

        {/* Media */}
        {currentStory.mediaUrl && (
          <div className="absolute inset-0 z-[1]">
            {isVideo ? (
              <video
                ref={videoRef}
                key={currentStory.id}
                src={currentStory.mediaUrl}
                autoPlay
                playsInline
                muted={muted}
                className="w-full h-full object-cover"
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  if (el.duration) setProgress((el.currentTime / el.duration) * 100);
                }}
                onEnded={goToNextStory}
                style={{ display: paused ? "none" : "block" }}
              />
            ) : (
              <img
                key={currentStory.id}
                src={currentStory.mediaUrl}
                alt="Story"
                className="w-full h-full object-cover"
              />
            )}
            {/* overlay for readability */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/60" />
          </div>
        )}

        {/* Progress bars */}
        <div className="absolute top-4 left-3 right-3 z-30 flex gap-[3px]">
          {currentUser.stories.map((_story: unknown, i: number) => (
            <div key={i} className="flex-1 h-[2.5px] bg-white/25 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-white rounded-full"
                style={{
                  width: i < storyIdx ? "100%" : i === storyIdx ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-9 left-4 right-4 z-30 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar className="h-10 w-10 ring-2 ring-white/80 ring-offset-1 ring-offset-transparent">
              <AvatarImage src={currentUser.user.avatarUrl ?? undefined} />
              <AvatarFallback className="bg-white/20 text-white font-bold">
                {currentUser.user.username[0].toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <div className="flex items-center gap-1">
                <span className="text-white text-[13px] font-bold leading-none">
                  {currentUser.user.username}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-white/60 text-[10px]">{timeAgo}</span>
                {currentStory.viewsCount > 0 && (
                  <>
                    <span className="text-white/40 text-[10px]">·</span>
                    <span className="text-white/70 text-[10px]">👁 {currentStory.viewsCount}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMuted(!muted)}
              className="text-white/80 hover:text-white transition-colors"
            >
              {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
            </button>
            <button className="text-white/80 hover:text-white transition-colors">
              <MoreHorizontal size={19} />
            </button>
            <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
              <X size={19} />
            </button>
          </div>
        </div>

        {/* Tap zones */}
        <button
          className="absolute left-0 top-0 bottom-36 w-[35%] z-20"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => { setPaused(false); goToPrevStory(); }}
        />
        <button
          className="absolute right-0 top-0 bottom-36 w-[35%] z-20"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => { setPaused(false); goToNextStory(); }}
        />

        {/* Prev / Next user arrows */}
        {userIdx > 0 && (
          <button
            onClick={() => { setUserIdx((u) => u - 1); setStoryIdx(0); setProgress(0); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        {userIdx < userStories.length - 1 && (
          <button
            onClick={() => { setUserIdx((u) => u + 1); setStoryIdx(0); setProgress(0); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white"
          >
            <ChevronRight size={20} />
          </button>
        )}

        {/* Floating emojis */}
        <div className="absolute inset-0 z-25 pointer-events-none overflow-hidden">
          <AnimatePresence>
            {floatingEmojis.map(({ id, emoji, x }) => (
              <motion.span
                key={id}
                initial={{ y: 720, x, opacity: 1, scale: 1 }}
                animate={{ y: 80, opacity: 0, scale: 1.7 }}
                transition={{ duration: 2.2, ease: [0.2, 0.8, 0.4, 1] }}
                className="absolute text-3xl select-none"
              >
                {emoji}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>

        {/* Pause indicator */}
        <AnimatePresence>
          {paused && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
            >
              <div className="w-14 h-14 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center gap-1.5">
                <div className="w-1.5 h-5 bg-white rounded-full" />
                <div className="w-1.5 h-5 bg-white rounded-full" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom gradient */}
        <div className="absolute bottom-0 left-0 right-0 h-48 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-10 pointer-events-none" />

        {/* Bottom UI */}
        <div className="absolute bottom-6 left-4 right-4 z-30 flex flex-col gap-2.5">
          {/* Quick emoji reactions */}
          <div className="flex items-center justify-center gap-2">
            {QUICK_EMOJIS.map((emoji) => (
              <motion.button
                key={emoji}
                whileTap={{ scale: 1.5 }}
                onClick={() => sendFloatingEmoji(emoji)}
                className="w-11 h-11 bg-white/10 backdrop-blur-lg border border-white/20 rounded-full text-xl flex items-center justify-center hover:bg-white/20 transition-colors"
              >
                {emoji}
              </motion.button>
            ))}
          </div>

          {/* Reply row */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-xl border border-white/25 rounded-full px-4 py-2.5">
              <Smile size={15} className="text-white/50 shrink-0" />
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleReply()}
                placeholder={`Reply to ${currentUser.user.username}...`}
                className="flex-1 bg-transparent text-white text-[13px] placeholder-white/40 outline-none"
              />
            </div>
            <motion.button
              whileTap={{ scale: 0.88 }}
              onClick={handleReply}
              className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-lg shrink-0"
            >
              <Send size={14} className="text-gray-800" />
            </motion.button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
