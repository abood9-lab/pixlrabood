import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ImagePlus, Video, Loader2, CheckCircle, Sparkles, Type, Music, ChevronRight, ChevronLeft, Pause, Play } from "lucide-react";
import { useUploadStoryMedia, useCreateStory, useGenerateCaption } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";

interface StoryCreatorProps {
  onClose: () => void;
  onSuccess: () => void;
}

const TEXT_COLORS = [
  { label: "White", value: "white", bg: "bg-white" },
  { label: "Black", value: "black", bg: "bg-black" },
  { label: "Yellow", value: "#facc15", bg: "bg-yellow-400" },
  { label: "Pink", value: "#f472b6", bg: "bg-pink-400" },
  { label: "Cyan", value: "#22d3ee", bg: "bg-cyan-400" },
  { label: "Lime", value: "#a3e635", bg: "bg-lime-400" },
];

const TEXT_SIZES = [
  { label: "S", value: "text-base", class: "text-base" },
  { label: "M", value: "text-2xl", class: "text-2xl" },
  { label: "L", value: "text-4xl", class: "text-4xl" },
];

export const MUSIC_TRACKS = [
  { id: "chill", name: "Midnight Chill", artist: "Lo-Fi Studio", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", emoji: "🌙", from: "from-indigo-500", to: "to-purple-600" },
  { id: "summer", name: "Summer Vibes", artist: "Tropical Beats", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3", emoji: "☀️", from: "from-amber-400", to: "to-orange-500" },
  { id: "epic", name: "Epic Journey", artist: "Cinematic Co.", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3", emoji: "🎬", from: "from-red-500", to: "to-rose-700" },
  { id: "romantic", name: "Sweet Love", artist: "Romance Strings", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3", emoji: "💕", from: "from-pink-400", to: "to-fuchsia-600" },
  { id: "dance", name: "Dance Floor", artist: "Club Remix", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3", emoji: "🎉", from: "from-violet-500", to: "to-indigo-600" },
  { id: "lofi", name: "Study Session", artist: "Lo-Fi Beats", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-9.mp3", emoji: "📚", from: "from-teal-400", to: "to-emerald-600" },
  { id: "power", name: "Rise Up", artist: "Power Beats", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-11.mp3", emoji: "🔥", from: "from-orange-400", to: "to-red-600" },
  { id: "acoustic", name: "Morning Light", artist: "Acoustic Studio", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-13.mp3", emoji: "🎸", from: "from-lime-400", to: "to-green-600" },
];

type Step = "pick" | "design" | "music" | "uploading" | "done";

export function StoryCreator({ onClose, onSuccess }: StoryCreatorProps) {
  const [step, setStep] = useState<Step>("pick");
  const [preview, setPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [textColor, setTextColor] = useState("white");
  const [textSize, setTextSize] = useState("text-2xl");
  const [selectedTrack, setSelectedTrack] = useState<typeof MUSIC_TRACKS[0] | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const uploadMutation = useUploadStoryMedia();
  const createMutation = useCreateStory();
  const captionMutation = useGenerateCaption();

  useEffect(() => {
    return () => { audioRef.current?.pause(); };
  }, []);

  const stopAudio = () => {
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.currentTime = 0;
    setPlayingTrackId(null);
  };

  const handleTrackPreview = (track: typeof MUSIC_TRACKS[0]) => {
    if (playingTrackId === track.id) { stopAudio(); return; }
    stopAudio();
    const audio = new Audio(track.url);
    audio.volume = 0.4;
    audio.play().catch(() => {});
    audio.onended = () => setPlayingTrackId(null);
    audioRef.current = audio;
    setPlayingTrackId(track.id);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { toast({ title: "File too large", description: "Max 20MB", variant: "destructive" }); return; }
    setMediaType(file.type.startsWith("video") ? "video" : "image");
    const reader = new FileReader();
    reader.onloadend = () => { setPreview(reader.result as string); setStep("design"); };
    reader.readAsDataURL(file);
  };

  const handleAICaption = async () => {
    if (!preview) return;
    setAiLoading(true);
    try {
      let url = uploadedUrl;
      if (!url) {
        const mimeType = preview.split(";")[0].split(":")[1] ?? "image/jpeg";
        const base64Data = preview.split(",")[1] ?? preview;
        const result = await uploadMutation.mutateAsync({ data: { data: base64Data, mimeType } });
        url = result.url;
        setUploadedUrl(url);
      }
      const result = await captionMutation.mutateAsync({ data: { imageUrl: url } });
      setCaption(result.caption);
    } catch {
      toast({ title: "AI failed", description: "Couldn't generate caption", variant: "destructive" });
    } finally {
      setAiLoading(false);
    }
  };

  const handleShare = async () => {
    if (!preview) return;
    stopAudio();
    setStep("uploading");
    try {
      let url = uploadedUrl;
      if (!url) {
        const mimeType = preview.split(";")[0].split(":")[1] ?? "image/jpeg";
        const base64Data = preview.split(",")[1] ?? preview;
        const result = await uploadMutation.mutateAsync({ data: { data: base64Data, mimeType } });
        url = result.url;
      }
      await createMutation.mutateAsync({
        data: {
          mediaUrl: url,
          mediaType,
          caption: caption.trim() || null,
          textColor: caption.trim() ? textColor : null,
          musicTrack: selectedTrack?.name ?? null,
          musicUrl: selectedTrack?.url ?? null,
          musicArtist: selectedTrack?.artist ?? null,
        },
      });
      setStep("done");
      setTimeout(() => { onSuccess(); onClose(); }, 1400);
    } catch {
      toast({ title: "Upload failed", description: "Please try again", variant: "destructive" });
      setStep("music");
    }
  };

  const stepIndex = ["pick", "design", "music"].indexOf(step);
  const totalSteps = 3;

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[420px] h-[100dvh] md:h-[90vh] md:max-h-[900px] overflow-hidden md:rounded-[32px] bg-zinc-950 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/10 z-20">
          <button onClick={() => { stopAudio(); step === "design" ? setStep("pick") : step === "music" ? setStep("design") : onClose(); }} className="text-white/70 hover:text-white transition-colors">
            {step === "pick" ? <X size={22} /> : <ChevronLeft size={22} />}
          </button>
          <div className="flex flex-col items-center">
            <span className="text-white font-semibold text-base">
              {step === "pick" ? "New Story" : step === "design" ? "Design" : step === "music" ? "Music" : ""}
            </span>
            {stepIndex >= 0 && (
              <div className="flex gap-1 mt-1">
                {Array.from({ length: totalSteps }).map((_, i) => (
                  <div key={i} className={`h-[2px] w-8 rounded-full transition-all ${i <= stepIndex ? "bg-fuchsia-500" : "bg-white/20"}`} />
                ))}
              </div>
            )}
          </div>
          {(step === "design" || step === "music") && (
            <Button onClick={step === "design" ? () => setStep("music") : handleShare} size="sm"
              className="bg-gradient-to-r from-fuchsia-500 to-indigo-500 text-white border-0 rounded-full px-4 font-semibold">
              {step === "design" ? "Next" : "Share"}
            </Button>
          )}
          {(step === "pick" || step === "uploading" || step === "done") && <div className="w-16" />}
        </div>

        {/* Body */}
        <div className="flex-1 relative overflow-hidden">
          <AnimatePresence mode="wait">

            {/* STEP 1: Pick */}
            {step === "pick" && (
              <motion.div key="pick" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
                className="flex flex-col items-center justify-center gap-8 px-8 text-center h-full">
                <div className="w-28 h-28 rounded-full bg-gradient-to-br from-fuchsia-500 to-indigo-600 flex items-center justify-center shadow-2xl shadow-fuchsia-900/50">
                  <ImagePlus size={44} className="text-white" />
                </div>
                <div>
                  <h2 className="text-white text-2xl font-black mb-2">Create a Story</h2>
                  <p className="text-white/50 text-sm leading-relaxed">Share a photo or video — add text, AI captions & music</p>
                </div>
                <div className="flex gap-3 w-full">
                  {[{ icon: ImagePlus, label: "Photo", color: "text-fuchsia-400" }, { icon: Video, label: "Video", color: "text-indigo-400" }].map(({ icon: Icon, label, color }) => (
                    <button key={label} onClick={() => fileInputRef.current?.click()}
                      className="flex-1 flex flex-col items-center gap-2 bg-white/8 hover:bg-white/14 border border-white/15 rounded-2xl py-6 transition-all active:scale-95">
                      <Icon size={26} className={color} />
                      <span className="text-white text-sm font-semibold">{label}</span>
                    </button>
                  ))}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFileSelect} />
              </motion.div>
            )}

            {/* STEP 2: Design */}
            {step === "design" && preview && (
              <motion.div key="design" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col h-full">
                {/* Preview with text overlay */}
                <div className="relative flex-1 overflow-hidden">
                  {mediaType === "video" ? (
                    <video src={preview} autoPlay loop muted playsInline className="w-full h-full object-cover" />
                  ) : (
                    <img src={preview} alt="Preview" className="w-full h-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/40" />
                  {/* Text overlay preview */}
                  {caption && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-6">
                      <p className={`${textSize} font-black text-center drop-shadow-lg leading-tight max-w-xs break-words`} style={{ color: textColor, textShadow: "0 2px 8px rgba(0,0,0,0.8)" }}>
                        {caption}
                      </p>
                    </div>
                  )}
                </div>

                {/* Design controls */}
                <div className="bg-zinc-900 px-4 py-3 flex flex-col gap-3 border-t border-white/10">
                  {/* Text input */}
                  <div className="flex items-start gap-2">
                    <Type size={16} className="text-white/50 mt-2 shrink-0" />
                    <textarea
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Add text to your story..."
                      rows={2}
                      className="flex-1 bg-white/10 rounded-xl px-3 py-2 text-white text-sm placeholder-white/40 outline-none resize-none border border-white/15 focus:border-fuchsia-500 transition-colors"
                    />
                    <button onClick={handleAICaption} disabled={aiLoading}
                      className="flex flex-col items-center gap-0.5 bg-gradient-to-br from-fuchsia-500 to-indigo-500 rounded-xl px-2.5 py-2 min-w-[52px] hover:opacity-90 active:scale-95 transition-all disabled:opacity-60">
                      {aiLoading ? <Loader2 size={16} className="text-white animate-spin" /> : <Sparkles size={16} className="text-white" />}
                      <span className="text-white text-[9px] font-bold">AI</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4">
                    {/* Color picker */}
                    <div className="flex gap-1.5">
                      {TEXT_COLORS.map(c => (
                        <button key={c.value} onClick={() => setTextColor(c.value)}
                          className={`w-6 h-6 rounded-full ${c.bg} transition-all ${textColor === c.value ? "ring-2 ring-white ring-offset-1 ring-offset-zinc-900 scale-110" : "opacity-70 hover:opacity-100"}`} />
                      ))}
                    </div>
                    {/* Size picker */}
                    <div className="flex gap-1.5 ml-auto">
                      {TEXT_SIZES.map(s => (
                        <button key={s.value} onClick={() => setTextSize(s.value)}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold transition-all ${textSize === s.value ? "bg-fuchsia-500" : "bg-white/10 hover:bg-white/20"} ${s.class}`}>
                          A
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* STEP 3: Music */}
            {step === "music" && (
              <motion.div key="music" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex flex-col h-full">
                <div className="flex-1 overflow-y-auto px-4 py-4">
                  <div className="flex items-center gap-2 mb-4">
                    <Music size={18} className="text-fuchsia-400" />
                    <span className="text-white font-semibold">Choose a vibe</span>
                    {selectedTrack && (
                      <button onClick={() => { setSelectedTrack(null); stopAudio(); }}
                        className="ml-auto text-white/50 text-xs hover:text-white/80 underline">
                        Remove
                      </button>
                    )}
                  </div>

                  {/* No music option */}
                  <button onClick={() => { setSelectedTrack(null); stopAudio(); }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl mb-2 transition-all ${!selectedTrack ? "bg-white/15 border border-white/30" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}>
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-xl">🔇</div>
                    <div className="text-left">
                      <div className="text-white text-sm font-semibold">No Music</div>
                      <div className="text-white/50 text-xs">Keep it silent</div>
                    </div>
                    {!selectedTrack && <div className="ml-auto w-5 h-5 rounded-full bg-fuchsia-500 flex items-center justify-center"><div className="w-2 h-2 rounded-full bg-white" /></div>}
                  </button>

                  <div className="grid grid-cols-1 gap-2">
                    {MUSIC_TRACKS.map((track) => (
                      <motion.div key={track.id} whileTap={{ scale: 0.97 }}
                        className={`flex items-center gap-3 px-4 py-3 rounded-2xl cursor-pointer transition-all border ${selectedTrack?.id === track.id ? "border-white/30 bg-white/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                        onClick={() => { setSelectedTrack(track); }}>
                        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${track.from} ${track.to} flex items-center justify-center text-xl shrink-0`}>
                          {track.emoji}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-white text-sm font-semibold truncate">{track.name}</div>
                          <div className="text-white/50 text-xs truncate">{track.artist}</div>
                        </div>
                        <button onClick={(e) => { e.stopPropagation(); handleTrackPreview(track); }}
                          className="w-9 h-9 bg-white/10 rounded-full flex items-center justify-center hover:bg-white/20 transition-colors shrink-0">
                          {playingTrackId === track.id ? <Pause size={14} className="text-white" /> : <Play size={14} className="text-white ml-0.5" />}
                        </button>
                        {selectedTrack?.id === track.id && <div className="w-5 h-5 rounded-full bg-fuchsia-500 flex items-center justify-center shrink-0"><div className="w-2 h-2 rounded-full bg-white" /></div>}
                      </motion.div>
                    ))}
                  </div>
                </div>

                {/* Selected track preview bar */}
                {selectedTrack && (
                  <div className={`px-4 py-3 bg-gradient-to-r ${selectedTrack.from} ${selectedTrack.to} bg-opacity-20 border-t border-white/10 flex items-center gap-3`}>
                    <span className="text-2xl">{selectedTrack.emoji}</span>
                    <div>
                      <div className="text-white text-sm font-bold">{selectedTrack.name}</div>
                      <div className="text-white/70 text-xs">{selectedTrack.artist}</div>
                    </div>
                    <div className="ml-auto flex gap-0.5">
                      {[3, 5, 4, 6, 3, 5, 7, 4, 3, 5].map((h, i) => (
                        <motion.div key={i} className="w-0.5 bg-white rounded-full"
                          animate={{ height: [h * 2, h * 4, h * 2] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.07 }} />
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* UPLOADING */}
            {step === "uploading" && (
              <motion.div key="uploading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center gap-5 h-full">
                <div className="relative w-24 h-24">
                  <motion.div className="absolute inset-0 rounded-full bg-gradient-to-br from-fuchsia-500 to-indigo-500 opacity-30"
                    animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 1.5, repeat: Infinity }} />
                  <div className="absolute inset-0 rounded-full bg-gradient-to-br from-fuchsia-500 to-indigo-500 flex items-center justify-center">
                    <Loader2 size={36} className="text-white animate-spin" />
                  </div>
                </div>
                <p className="text-white text-lg font-semibold">Sharing your story...</p>
                <p className="text-white/50 text-sm">Just a moment ✨</p>
              </motion.div>
            )}

            {/* DONE */}
            {step === "done" && (
              <motion.div key="done" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.5 }}
                className="flex flex-col items-center justify-center gap-5 h-full">
                <div className="w-24 h-24 bg-gradient-to-br from-fuchsia-500 to-indigo-500 rounded-full flex items-center justify-center shadow-2xl shadow-fuchsia-900/50">
                  <CheckCircle size={44} className="text-white" />
                </div>
                <p className="text-white text-xl font-black">Story shared! 🎉</p>
                <p className="text-white/50 text-sm">Your story is live for 24 hours</p>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
