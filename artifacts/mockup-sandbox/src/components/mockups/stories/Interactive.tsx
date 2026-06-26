import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, MoreHorizontal, Camera, Music, MapPin, AtSign, Send, Smile } from "lucide-react";

const STORY_FRAMES = [
  { type: "normal", bg: "from-violet-600 via-purple-600 to-indigo-700", emoji: "🎨", text: "Design thinking session" },
  { type: "poll", bg: "from-pink-500 via-rose-500 to-orange-500" },
  { type: "quiz", bg: "from-blue-500 via-cyan-500 to-teal-500" },
];

const STICKER_EMOJIS = ["🔥", "💫", "⭐", "🎯", "💥"];

export function Interactive() {
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const [pollVote, setPollVote] = useState<number | null>(null);
  const [quizAnswer, setQuizAnswer] = useState<number | null>(null);
  const [emojiFloat, setEmojiFloat] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [reply, setReply] = useState("");
  const [stickerIdx, setStickerIdx] = useState(0);
  const emojiIdRef = useRef(0);
  const DURATION = 6000;

  useEffect(() => {
    const iv = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          setCurrent((c) => (c + 1) % STORY_FRAMES.length);
          return 0;
        }
        return p + (100 / (DURATION / 100));
      });
    }, 100);
    return () => clearInterval(iv);
  }, [current]);

  useEffect(() => { setProgress(0); }, [current]);

  const floatEmoji = (emoji: string) => {
    const id = emojiIdRef.current++;
    setEmojiFloat((prev) => [...prev, { id, emoji, x: Math.random() * 200 + 80 }]);
    setTimeout(() => setEmojiFloat((prev) => prev.filter((e) => e.id !== id)), 2000);
  };

  const frame = STORY_FRAMES[current];

  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="relative w-[390px] h-[844px] overflow-hidden rounded-3xl shadow-2xl">

        {/* Background */}
        <motion.div
          key={current}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
          className={`absolute inset-0 bg-gradient-to-br ${frame.bg}`}
        />

        {/* Progress bars */}
        <div className="absolute top-4 left-3 right-3 z-20 flex gap-1">
          {STORY_FRAMES.map((_, i) => (
            <div key={i} className="flex-1 h-[3px] bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all"
                style={{ width: i < current ? "100%" : i === current ? `${progress}%` : "0%" }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-9 left-4 right-4 z-20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-full ring-2 ring-white/80 ring-offset-1 ring-offset-transparent overflow-hidden bg-white/20 flex items-center justify-center">
              <img src="https://api.dicebear.com/9.x/notionists/svg?seed=alex" className="w-full h-full object-cover" alt="" />
            </div>
            <div>
              <div className="flex items-center gap-1">
                <p className="text-white text-sm font-bold">alex.creates</p>
                <div className="w-3.5 h-3.5 bg-blue-400 rounded-full flex items-center justify-center">
                  <span className="text-white text-[7px] font-bold">✓</span>
                </div>
              </div>
              <p className="text-white/60 text-[11px]">5 minutes ago · <span className="text-white/80">👁 247 views</span></p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className="text-white/90"><MoreHorizontal size={20} /></button>
            <button className="text-white/90"><X size={20} /></button>
          </div>
        </div>

        {/* Navigation taps */}
        <button className="absolute left-0 top-0 bottom-28 w-1/3 z-10" onClick={() => setCurrent((c) => Math.max(0, c - 1))} />
        <button className="absolute right-0 top-0 bottom-28 w-1/3 z-10" onClick={() => setCurrent((c) => (c + 1) % STORY_FRAMES.length)} />

        {/* Story content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 pointer-events-none px-6">
          <AnimatePresence mode="wait">
            {frame.type === "normal" && (
              <motion.div
                key="normal"
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
                className="text-center w-full"
              >
                <div className="text-7xl mb-5">{frame.emoji}</div>
                <p className="text-white text-3xl font-black drop-shadow-xl leading-tight">{frame.text}</p>
                {/* Floating stickers */}
                <div className="mt-6 flex justify-center gap-2">
                  {[
                    { icon: <MapPin size={12} />, label: "Dubai, UAE" },
                    { icon: <Music size={12} />, label: "Lo-fi beats" },
                  ].map((s, i) => (
                    <div key={i} className="flex items-center gap-1 bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 text-white text-xs font-medium">
                      {s.icon} {s.label}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {frame.type === "poll" && (
              <motion.div
                key="poll"
                initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className="w-full pointer-events-auto"
              >
                <div className="bg-white/15 backdrop-blur-xl border border-white/30 rounded-3xl p-6 shadow-xl">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-2xl">📊</span>
                    <span className="text-white/70 text-xs font-semibold uppercase tracking-widest">Poll</span>
                  </div>
                  <p className="text-white text-xl font-black mb-5 leading-tight">Which design style do you prefer?</p>
                  {["Minimalist ✨", "Maximalist 🎨"].map((opt, i) => (
                    <button
                      key={i}
                      onClick={() => setPollVote(i)}
                      className="w-full mb-3 last:mb-0 relative overflow-hidden rounded-xl border border-white/30 text-left"
                    >
                      {pollVote !== null && (
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: i === 0 ? "62%" : "38%" }}
                          transition={{ duration: 0.8, ease: "easeOut" }}
                          className={`absolute inset-0 ${pollVote === i ? "bg-white/40" : "bg-white/15"}`}
                        />
                      )}
                      <div className="relative flex items-center justify-between px-4 py-3">
                        <span className="text-white font-semibold text-sm">{opt}</span>
                        {pollVote !== null && (
                          <span className="text-white/80 text-xs font-bold">{i === 0 ? "62%" : "38%"}</span>
                        )}
                      </div>
                    </button>
                  ))}
                  {pollVote !== null && (
                    <p className="text-white/60 text-xs text-center mt-3">148 votes so far</p>
                  )}
                </div>
              </motion.div>
            )}

            {frame.type === "quiz" && (
              <motion.div
                key="quiz"
                initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className="w-full pointer-events-auto"
              >
                <div className="bg-white/15 backdrop-blur-xl border border-white/30 rounded-3xl p-6 shadow-xl">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-2xl">🧠</span>
                    <span className="text-white/70 text-xs font-semibold uppercase tracking-widest">Quiz</span>
                  </div>
                  <p className="text-white text-xl font-black mb-5 leading-tight">What year was the iPhone launched?</p>
                  {[["2005", false], ["2007", true], ["2008", false], ["2010", false]].map(([opt, correct], i) => (
                    <button
                      key={i}
                      onClick={() => setQuizAnswer(i)}
                      className={`w-full mb-2 last:mb-0 rounded-xl border text-sm font-semibold py-3 px-4 text-left transition-all ${
                        quizAnswer === null
                          ? "border-white/30 text-white bg-white/10"
                          : quizAnswer === i
                            ? correct ? "border-green-400 bg-green-400/30 text-white" : "border-red-400 bg-red-400/30 text-white"
                            : correct && quizAnswer !== null
                              ? "border-green-400 bg-green-400/20 text-white"
                              : "border-white/20 text-white/50 bg-white/5"
                      }`}
                    >
                      {quizAnswer !== null && (correct ? "✅ " : quizAnswer === i ? "❌ " : "")}{opt as string}
                    </button>
                  ))}
                  {quizAnswer !== null && (
                    <p className="text-white/70 text-xs text-center mt-3 font-medium">
                      {quizAnswer === 1 ? "🎉 Correct! 73% got this right." : "😅 The answer was 2007!"}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating emojis */}
        <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
          <AnimatePresence>
            {emojiFloat.map(({ id, emoji, x }) => (
              <motion.div
                key={id}
                initial={{ y: 700, x, opacity: 1 }}
                animate={{ y: 100, opacity: 0 }}
                exit={{}}
                transition={{ duration: 2, ease: "easeOut" }}
                className="absolute text-3xl"
              >
                {emoji}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Bottom gradient */}
        <div className="absolute bottom-0 left-0 right-0 h-36 bg-gradient-to-t from-black/70 to-transparent z-10 pointer-events-none" />

        {/* Bottom actions */}
        <div className="absolute bottom-6 left-4 right-4 z-20 space-y-3">
          {/* Quick emoji reactions */}
          <div className="flex justify-center gap-3">
            {STICKER_EMOJIS.map((emoji, i) => (
              <motion.button
                key={i}
                whileTap={{ scale: 1.4 }}
                onClick={() => floatEmoji(emoji)}
                className="text-2xl w-11 h-11 bg-white/10 backdrop-blur-md border border-white/20 rounded-full flex items-center justify-center hover:bg-white/20 transition-colors"
              >
                {emoji}
              </motion.button>
            ))}
          </div>
          {/* Reply row */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/30 rounded-full px-4 py-2.5">
              <Smile size={16} className="text-white/60 shrink-0" />
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Send a message..."
                className="flex-1 bg-transparent text-white text-sm placeholder-white/50 outline-none"
              />
            </div>
            <motion.button
              whileTap={{ scale: 0.9 }}
              className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-lg"
            >
              <Send size={15} className="text-gray-800 ml-0.5" />
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}
