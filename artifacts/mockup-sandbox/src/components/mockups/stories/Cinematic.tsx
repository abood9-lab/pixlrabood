import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, MoreHorizontal, Volume2, VolumeX, Heart, Send, ChevronLeft, ChevronRight } from "lucide-react";

const STORIES = [
  {
    id: 1,
    user: "sara_designs",
    avatar: "https://api.dicebear.com/9.x/notionists/svg?seed=sara",
    time: "2m ago",
    bg: "from-rose-500 via-fuchsia-600 to-indigo-700",
    text: "Golden hour vibes ✨",
    emoji: "🌅",
  },
  {
    id: 2,
    user: "sara_designs",
    avatar: "https://api.dicebear.com/9.x/notionists/svg?seed=sara",
    time: "15m ago",
    bg: "from-amber-400 via-orange-500 to-red-600",
    text: "Coffee & code ☕",
    emoji: "☕",
  },
  {
    id: 3,
    user: "sara_designs",
    avatar: "https://api.dicebear.com/9.x/notionists/svg?seed=sara",
    time: "1h ago",
    bg: "from-cyan-400 via-teal-500 to-emerald-600",
    text: "New project loading...",
    emoji: "🚀",
  },
];

const REACTIONS = ["❤️", "🔥", "😍", "😮", "👏", "😢"];

export function Cinematic() {
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [sentReaction, setSentReaction] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const DURATION = 4000;

  useEffect(() => {
    if (paused) return;
    intervalRef.current = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          setCurrent((c) => Math.min(c + 1, STORIES.length - 1));
          return 0;
        }
        return p + (100 / (DURATION / 100));
      });
    }, 100);
    return () => clearInterval(intervalRef.current!);
  }, [paused, current]);

  useEffect(() => {
    setProgress(0);
  }, [current]);

  const handleReaction = (emoji: string) => {
    setSentReaction(emoji);
    setShowReactions(false);
    setTimeout(() => setSentReaction(null), 1500);
  };

  const story = STORIES[current];

  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="relative w-[390px] h-[844px] overflow-hidden rounded-3xl shadow-2xl">
        {/* Background gradient */}
        <motion.div
          key={current}
          initial={{ opacity: 0, scale: 1.05 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className={`absolute inset-0 bg-gradient-to-b ${story.bg}`}
        />

        {/* Hold to pause overlay */}
        <div
          className="absolute inset-0 z-10"
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        />

        {/* Progress bars */}
        <div className="absolute top-4 left-3 right-3 z-20 flex gap-1">
          {STORIES.map((_, i) => (
            <div key={i} className="flex-1 h-[2.5px] bg-white/30 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-white rounded-full"
                style={{
                  width: i < current ? "100%" : i === current ? `${progress}%` : "0%",
                }}
                transition={{ ease: "linear" }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-9 left-4 right-4 z-20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full ring-2 ring-white overflow-hidden bg-white/20">
              <img src={story.avatar} className="w-full h-full object-cover" alt="" />
            </div>
            <div>
              <p className="text-white text-sm font-semibold">{story.user}</p>
              <p className="text-white/60 text-xs">{story.time}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setMuted(!muted)} className="text-white/80 z-20 relative">
              {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
            <button className="text-white/80 z-20 relative">
              <MoreHorizontal size={20} />
            </button>
            <button className="text-white/80 z-20 relative">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Navigation areas */}
        <button
          className="absolute left-0 top-0 bottom-24 w-1/3 z-20"
          onClick={() => { setCurrent(Math.max(0, current - 1)); setProgress(0); }}
        />
        <button
          className="absolute right-0 top-0 bottom-24 w-1/3 z-20"
          onClick={() => { setCurrent(Math.min(STORIES.length - 1, current + 1)); setProgress(0); }}
        />

        {/* Center story content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 pointer-events-none">
          <motion.div
            key={current}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, type: "spring" }}
            className="text-center"
          >
            <div className="text-8xl mb-4">{story.emoji}</div>
            <p className="text-white text-2xl font-bold drop-shadow-lg px-8">{story.text}</p>
          </motion.div>
        </div>

        {/* Floating reaction */}
        <AnimatePresence>
          {sentReaction && (
            <motion.div
              initial={{ y: 0, opacity: 1, scale: 1 }}
              animate={{ y: -120, opacity: 0, scale: 1.8 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              className="absolute bottom-36 left-1/2 -translate-x-1/2 z-30 text-5xl"
            >
              {sentReaction}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom gradient */}
        <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-black/80 to-transparent z-10 pointer-events-none" />

        {/* Reaction picker */}
        <AnimatePresence>
          {showReactions && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.9 }}
              className="absolute bottom-28 left-4 right-4 z-30 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl p-4 flex justify-around"
            >
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  className="text-2xl hover:scale-125 transition-transform"
                  onClick={() => handleReaction(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom actions */}
        <div className="absolute bottom-6 left-4 right-4 z-20 flex items-center gap-3">
          <div className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/30 rounded-full px-4 py-2.5">
            <input
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder={`Reply to ${story.user}...`}
              className="flex-1 bg-transparent text-white text-sm placeholder-white/50 outline-none"
            />
          </div>
          <button
            onClick={() => setShowReactions(!showReactions)}
            className="w-10 h-10 flex items-center justify-center text-xl bg-white/10 backdrop-blur-md border border-white/30 rounded-full"
          >
            ❤️
          </button>
          <button className="w-10 h-10 flex items-center justify-center bg-white/10 backdrop-blur-md border border-white/30 rounded-full text-white">
            <Send size={16} />
          </button>
        </div>

        {/* Pause indicator */}
        <AnimatePresence>
          {paused && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
            >
              <div className="w-16 h-16 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center">
                <div className="flex gap-1.5">
                  <div className="w-1.5 h-6 bg-white rounded-full" />
                  <div className="w-1.5 h-6 bg-white rounded-full" />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
