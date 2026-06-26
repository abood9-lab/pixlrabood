import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, MoreHorizontal, Volume2, VolumeX, MapPin, Music, Send, Smile } from "lucide-react";

const STORY_FRAMES = [
  {
    id: 0,
    type: "normal" as const,
    bg: "from-rose-500 via-fuchsia-600 to-indigo-700",
    emoji: "🌅",
    text: "Golden hour vibes",
    tags: [
      { icon: <MapPin size={11} />, label: "Dubai, UAE" },
      { icon: <Music size={11} />, label: "Lofi beats" },
    ],
  },
  {
    id: 1,
    type: "poll" as const,
    bg: "from-amber-400 via-orange-500 to-rose-600",
    question: "Which design style do you prefer?",
    options: ["Minimalist ✨", "Maximalist 🎨"],
    votes: [62, 38],
  },
  {
    id: 2,
    type: "quiz" as const,
    bg: "from-blue-500 via-cyan-500 to-teal-500",
    question: "What year was the iPhone launched?",
    options: ["2005", "2007", "2008", "2010"],
    correct: 1,
  },
  {
    id: 3,
    type: "normal" as const,
    bg: "from-violet-600 via-purple-600 to-indigo-700",
    emoji: "🚀",
    text: "New project loading...",
    tags: [{ icon: <Music size={11} />, label: "Synthwave" }],
  },
];

const QUICK_EMOJIS = ["❤️", "🔥", "😍", "👏", "😮"];
const STORY_DURATION = 5000;

export function Ultimate() {
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [pollVote, setPollVote] = useState<number | null>(null);
  const [quizAnswer, setQuizAnswer] = useState<number | null>(null);
  const [reply, setReply] = useState("");
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const emojiIdRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const frame = STORY_FRAMES[current];
  const isInteractive = frame.type === "poll" || frame.type === "quiz";

  useEffect(() => {
    if (paused || isInteractive) return;
    timerRef.current = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          goNext();
          return 0;
        }
        return p + 100 / (STORY_DURATION / 100);
      });
    }, 100);
    return () => clearInterval(timerRef.current!);
  }, [paused, current, isInteractive]);

  useEffect(() => {
    setProgress(0);
    setPollVote(null);
    setQuizAnswer(null);
  }, [current]);

  const goNext = () => setCurrent((c) => Math.min(c + 1, STORY_FRAMES.length - 1));
  const goPrev = () => { setCurrent((c) => Math.max(c - 1, 0)); setProgress(0); };

  const sendFloatingEmoji = (emoji: string) => {
    const id = emojiIdRef.current++;
    setFloatingEmojis((prev) => [...prev, { id, emoji, x: 60 + Math.random() * 240 }]);
    setTimeout(() => setFloatingEmojis((prev) => prev.filter((e) => e.id !== id)), 2200);
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="relative w-[390px] h-[844px] overflow-hidden rounded-[36px] shadow-[0_0_80px_rgba(0,0,0,0.8)]">

        {/* ── Background ── */}
        <motion.div
          key={`bg-${current}`}
          initial={{ opacity: 0, scale: 1.06 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45 }}
          className={`absolute inset-0 bg-gradient-to-br ${frame.bg}`}
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.08),transparent_60%)]" />

        {/* ── Progress bars ── */}
        <div className="absolute top-5 left-3 right-3 z-30 flex gap-[3px]">
          {STORY_FRAMES.map((_, i) => (
            <div key={i} className="flex-1 h-[2.5px] bg-white/25 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-white rounded-full"
                style={{ width: i < current ? "100%" : i === current ? `${progress}%` : "0%" }}
              />
            </div>
          ))}
        </div>

        {/* ── Header ── */}
        <div className="absolute top-10 left-4 right-4 z-30 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full ring-2 ring-white/80 ring-offset-[2px] ring-offset-transparent overflow-hidden">
              <img src="https://api.dicebear.com/9.x/notionists/svg?seed=pixlr" className="w-full h-full object-cover" alt="" />
            </div>
            <div>
              <div className="flex items-center gap-1">
                <span className="text-white text-[13px] font-bold leading-none">pixlr.user</span>
                <span className="w-3.5 h-3.5 bg-blue-400 rounded-full flex items-center justify-center text-[7px] text-white font-black">✓</span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-white/55 text-[10px]">3m ago</span>
                <span className="text-white/40 text-[10px]">·</span>
                <span className="text-white/65 text-[10px]">👁 {312 + current * 47} views</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setMuted(!muted)} className="text-white/80 hover:text-white transition-colors">
              {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
            </button>
            <button className="text-white/80 hover:text-white transition-colors">
              <MoreHorizontal size={19} />
            </button>
            <button className="text-white/80 hover:text-white transition-colors">
              <X size={19} />
            </button>
          </div>
        </div>

        {/* ── Tap zones (left / right) ── */}
        <button
          className="absolute left-0 top-0 bottom-32 w-[38%] z-20"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => { setPaused(false); if (progress < 10) goPrev(); }}
        />
        <button
          className="absolute right-0 top-0 bottom-32 w-[38%] z-20"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => { setPaused(false); if (progress < 10) goNext(); else { setProgress(100); } }}
        />

        {/* ── Story body ── */}
        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 px-6 pointer-events-none">
          <AnimatePresence mode="wait">

            {frame.type === "normal" && (
              <motion.div
                key={`normal-${current}`}
                initial={{ opacity: 0, y: 24, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.4, type: "spring", bounce: 0.3 }}
                className="text-center w-full"
              >
                <div className="text-8xl mb-5 drop-shadow-xl">{frame.emoji}</div>
                <p className="text-white text-[28px] font-black leading-tight drop-shadow-lg">{frame.text}</p>
                {frame.tags && (
                  <div className="mt-5 flex justify-center flex-wrap gap-2">
                    {frame.tags.map((tag, i) => (
                      <div key={i} className="flex items-center gap-1.5 bg-black/25 backdrop-blur-md border border-white/20 px-3 py-1.5 rounded-full text-white text-[11px] font-semibold">
                        {tag.icon}{tag.label}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {frame.type === "poll" && (
              <motion.div
                key="poll"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="w-full pointer-events-auto"
              >
                <div className="bg-black/30 backdrop-blur-2xl border border-white/20 rounded-3xl p-6 shadow-2xl">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xl">📊</span>
                    <span className="text-white/60 text-[10px] font-bold uppercase tracking-widest">استطلاع رأي</span>
                  </div>
                  <p className="text-white text-[18px] font-black mb-5 leading-tight">{frame.question}</p>
                  {frame.options.map((opt, i) => (
                    <button
                      key={i}
                      onClick={() => setPollVote(i)}
                      className="w-full mb-2.5 last:mb-0 relative overflow-hidden rounded-2xl border text-left transition-all duration-200"
                      style={{ borderColor: pollVote === i ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.25)" }}
                    >
                      {pollVote !== null && (
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${frame.votes[i]}%` }}
                          transition={{ duration: 0.7, ease: "easeOut", delay: 0.1 }}
                          className="absolute inset-0 rounded-2xl"
                          style={{ background: pollVote === i ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)" }}
                        />
                      )}
                      <div className="relative flex items-center justify-between px-4 py-3.5">
                        <span className="text-white font-semibold text-sm">{opt}</span>
                        {pollVote !== null && (
                          <span className="text-white font-bold text-sm">{frame.votes[i]}%</span>
                        )}
                      </div>
                    </button>
                  ))}
                  {pollVote !== null && (
                    <p className="text-white/50 text-[11px] text-center mt-3">
                      {frame.votes[0] + frame.votes[1] * 2} أصوات حتى الآن
                    </p>
                  )}
                </div>
              </motion.div>
            )}

            {frame.type === "quiz" && (
              <motion.div
                key="quiz"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="w-full pointer-events-auto"
              >
                <div className="bg-black/30 backdrop-blur-2xl border border-white/20 rounded-3xl p-6 shadow-2xl">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xl">🧠</span>
                    <span className="text-white/60 text-[10px] font-bold uppercase tracking-widest">اختبار</span>
                  </div>
                  <p className="text-white text-[18px] font-black mb-5 leading-tight">{frame.question}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {frame.options.map((opt, i) => {
                      const isCorrect = i === frame.correct;
                      const isChosen = quizAnswer === i;
                      const revealed = quizAnswer !== null;
                      return (
                        <button
                          key={i}
                          onClick={() => setQuizAnswer(i)}
                          className="relative rounded-2xl border py-3.5 px-4 text-sm font-bold text-left transition-all duration-300 overflow-hidden"
                          style={{
                            borderColor: !revealed ? "rgba(255,255,255,0.3)" : isCorrect ? "rgb(74,222,128)" : isChosen ? "rgb(248,113,113)" : "rgba(255,255,255,0.15)",
                            background: !revealed ? "rgba(255,255,255,0.1)" : isCorrect ? "rgba(74,222,128,0.25)" : isChosen ? "rgba(248,113,113,0.25)" : "rgba(255,255,255,0.05)",
                            color: !revealed || isCorrect || isChosen ? "white" : "rgba(255,255,255,0.4)",
                          }}
                        >
                          {revealed && isCorrect && <span className="mr-1">✅ </span>}
                          {revealed && isChosen && !isCorrect && <span className="mr-1">❌ </span>}
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {quizAnswer !== null && (
                    <motion.p
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-white/70 text-[11px] text-center mt-4 font-medium"
                    >
                      {quizAnswer === frame.correct ? "🎉 صحيح! 73% أجابوا صح." : "😅 الإجابة هي 2007!"}
                    </motion.p>
                  )}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* ── Floating emojis ── */}
        <div className="absolute inset-0 z-25 pointer-events-none overflow-hidden">
          <AnimatePresence>
            {floatingEmojis.map(({ id, emoji, x }) => (
              <motion.span
                key={id}
                initial={{ y: 720, x, opacity: 1, scale: 1 }}
                animate={{ y: 80, opacity: 0, scale: 1.6 }}
                transition={{ duration: 2.2, ease: [0.2, 0.8, 0.4, 1] }}
                className="absolute text-3xl select-none"
              >
                {emoji}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>

        {/* ── Pause indicator ── */}
        <AnimatePresence>
          {paused && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
            >
              <div className="w-14 h-14 bg-black/45 backdrop-blur-md rounded-full flex items-center justify-center gap-1">
                <div className="w-1.5 h-5 bg-white rounded-full" />
                <div className="w-1.5 h-5 bg-white rounded-full" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Bottom gradient ── */}
        <div className="absolute bottom-0 left-0 right-0 h-44 bg-gradient-to-t from-black/80 via-black/40 to-transparent z-10 pointer-events-none" />

        {/* ── Bottom UI ── */}
        <div className="absolute bottom-6 left-4 right-4 z-30 flex flex-col gap-2.5">

          {/* Quick emoji bar */}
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
                placeholder="أرسل رسالة..."
                dir="rtl"
                className="flex-1 bg-transparent text-white text-[13px] placeholder-white/40 outline-none text-right"
              />
            </div>
            <motion.button
              whileTap={{ scale: 0.88 }}
              className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-lg shrink-0"
            >
              <Send size={14} className="text-gray-800" />
            </motion.button>
          </div>

        </div>
      </div>
    </div>
  );
}
