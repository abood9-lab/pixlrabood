import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ImagePlus, Video, Loader2, CheckCircle } from "lucide-react";
import { useUploadStoryMedia, useCreateStory } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";

interface StoryCreatorProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function StoryCreator({ onClose, onSuccess }: StoryCreatorProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [step, setStep] = useState<"pick" | "preview" | "uploading" | "done">("pick");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const uploadMutation = useUploadStoryMedia();
  const createMutation = useCreateStory();

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 20MB", variant: "destructive" });
      return;
    }

    const type = file.type.startsWith("video") ? "video" : "image";
    setMediaType(type);

    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
      setStep("preview");
    };
    reader.readAsDataURL(file);
  };

  const handleShare = async () => {
    if (!preview) return;
    setStep("uploading");

    try {
      const mimeType = preview.split(";")[0].split(":")[1] ?? "image/jpeg";
      const base64Data = preview.split(",")[1] ?? preview;
      const uploadResult = await uploadMutation.mutateAsync({ data: { data: base64Data, mimeType } });
      await createMutation.mutateAsync({
        data: { mediaUrl: uploadResult.url, mediaType },
      });
      setStep("done");
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch {
      toast({ title: "Upload failed", description: "Please try again", variant: "destructive" });
      setStep("preview");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[420px] h-[100dvh] md:h-[90vh] md:max-h-[900px] overflow-hidden md:rounded-[32px] bg-zinc-950 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/10">
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors">
            <X size={22} />
          </button>
          <span className="text-white font-semibold text-base">New Story</span>
          {step === "preview" && (
            <Button
              onClick={handleShare}
              size="sm"
              className="bg-gradient-to-r from-fuchsia-500 to-indigo-500 text-white border-0 rounded-full px-4 font-semibold"
            >
              Share
            </Button>
          )}
          {step !== "preview" && <div className="w-16" />}
        </div>

        {/* Body */}
        <div className="flex-1 flex items-center justify-center relative overflow-hidden">
          <AnimatePresence mode="wait">
            {step === "pick" && (
              <motion.div
                key="pick"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="flex flex-col items-center gap-8 px-8 text-center"
              >
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-fuchsia-500 to-indigo-600 flex items-center justify-center shadow-xl shadow-fuchsia-900/40">
                  <ImagePlus size={36} className="text-white" />
                </div>
                <div>
                  <h2 className="text-white text-2xl font-black mb-2">Create a Story</h2>
                  <p className="text-white/50 text-sm leading-relaxed">
                    Share a photo or video that disappears after 24 hours.
                  </p>
                </div>
                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 flex flex-col items-center gap-2 bg-white/8 hover:bg-white/12 border border-white/15 rounded-2xl py-5 transition-all"
                  >
                    <ImagePlus size={24} className="text-fuchsia-400" />
                    <span className="text-white text-sm font-semibold">Photo</span>
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 flex flex-col items-center gap-2 bg-white/8 hover:bg-white/12 border border-white/15 rounded-2xl py-5 transition-all"
                  >
                    <Video size={24} className="text-indigo-400" />
                    <span className="text-white text-sm font-semibold">Video</span>
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </motion.div>
            )}

            {step === "preview" && preview && (
              <motion.div
                key="preview"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0"
              >
                {mediaType === "video" ? (
                  <video
                    src={preview}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img src={preview} alt="Preview" className="w-full h-full object-cover" />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/30" />
              </motion.div>
            )}

            {step === "uploading" && (
              <motion.div
                key="uploading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center gap-4"
              >
                <Loader2 size={48} className="text-fuchsia-400 animate-spin" />
                <p className="text-white text-lg font-semibold">Sharing your story...</p>
                <p className="text-white/50 text-sm">Uploading to Cloudinary</p>
              </motion.div>
            )}

            {step === "done" && (
              <motion.div
                key="done"
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", bounce: 0.5 }}
                className="flex flex-col items-center gap-4"
              >
                <div className="w-20 h-20 bg-gradient-to-br from-fuchsia-500 to-indigo-500 rounded-full flex items-center justify-center shadow-xl">
                  <CheckCircle size={36} className="text-white" />
                </div>
                <p className="text-white text-lg font-semibold">Story shared! 🎉</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
