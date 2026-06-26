import { useState, useRef } from "react";
import { useUploadPostMedia, useCreatePost, useGenerateCaption } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { ImagePlus, Video, X, Sparkles, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

const AI_PROMPTS = [
  "Generate a fun and engaging caption for this photo",
  "Write a motivational caption for this image",
  "Create a witty and creative caption",
  "Write a heartfelt and sincere caption",
  "Generate a trendy caption with good vibes",
];

export default function Create() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const uploadMutation = useUploadPostMedia();
  const createMutation = useCreatePost();
  const generateCaptionMutation = useGenerateCaption();

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (selected.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max size is 10MB", variant: "destructive" });
      return;
    }

    setFile(selected);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(selected);
  };

  const handleClear = () => {
    setFile(null);
    setPreview(null);
    setCaption("");
    setShowAiPanel(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleGenerateCaption = async (promptOverride?: string) => {
    const prompt = promptOverride ?? aiPrompt.trim();
    if (!prompt) {
      toast({ title: "Enter a prompt first", variant: "destructive" });
      return;
    }
    setAiGenerating(true);
    try {
      const result = await generateCaptionMutation.mutateAsync({ data: { prompt } });
      setCaption(result.caption);
      toast({ title: "Caption generated!", description: "You can edit it before posting." });
    } catch (e: any) {
      const msg = e?.message?.includes("not configured")
        ? "AI service not configured. Add your GROQ_API_KEY in Secrets."
        : "Failed to generate caption. Please try again.";
      toast({ title: "AI Error", description: msg, variant: "destructive" });
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!file || !preview) return;

    try {
      const mediaType = file.type.startsWith("video/") ? "video" : "image";

      const uploadRes = await uploadMutation.mutateAsync({
        data: { data: preview, mimeType: file.type }
      });

      await createMutation.mutateAsync({
        data: { caption, mediaUrl: uploadRes.url, mediaType }
      });

      toast({ title: "Post shared!" });
      setLocation("/");
    } catch (e: any) {
      toast({ title: "Failed to share post", description: e.message, variant: "destructive" });
    }
  };

  const isPosting = uploadMutation.isPending || createMutation.isPending;

  return (
    <div className="max-w-2xl mx-auto w-full pt-4 pb-24 md:pb-8 px-4">
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h1 className="font-bold text-lg tracking-tight">Create post</h1>
          {preview && (
            <Button
              onClick={handleSubmit}
              disabled={isPosting}
              className="rounded-full px-5 font-semibold"
            >
              {isPosting ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  {uploadMutation.isPending ? "Uploading..." : "Sharing..."}
                </span>
              ) : "Share"}
            </Button>
          )}
        </div>

        <div className="flex flex-col md:flex-row gap-0">
          {/* Media area */}
          <div className="w-full md:w-1/2 aspect-square bg-secondary flex items-center justify-center relative overflow-hidden">
            {!preview ? (
              <div
                className="text-center p-8 flex flex-col items-center gap-3 cursor-pointer w-full h-full justify-center hover:bg-secondary/80 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="rounded-2xl bg-muted p-5">
                  <ImagePlus className="w-10 h-10 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-base font-semibold mb-1">Select photo or video</p>
                  <p className="text-sm text-muted-foreground">Tap to choose from your device</p>
                </div>
                <Button variant="default" className="rounded-full px-6 mt-1">
                  Choose file
                </Button>
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/*,video/*"
                  onChange={handleFileSelect}
                />
              </div>
            ) : (
              <>
                {file?.type.startsWith("video/") ? (
                  <video src={preview} controls className="w-full h-full object-cover" />
                ) : (
                  <img src={preview} className="w-full h-full object-cover" alt="Preview" />
                )}
                <button
                  onClick={handleClear}
                  className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 text-white rounded-full h-8 w-8 flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Caption & AI panel */}
          <div className="w-full md:w-1/2 flex flex-col border-t md:border-t-0 md:border-l border-border">
            <Textarea
              placeholder={preview ? "Write a caption..." : "Select a photo first, then write a caption"}
              className="flex-1 min-h-[140px] md:min-h-[200px] border-none focus-visible:ring-0 resize-none text-sm px-5 py-4 bg-transparent"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={!preview}
            />

            {/* Character count */}
            {caption.length > 0 && (
              <div className="px-5 pb-2 text-right text-[11px] text-muted-foreground">
                {caption.length} / 2200
              </div>
            )}

            {/* AI Caption Generator */}
            {preview && (
              <div className="border-t border-border">
                <button
                  onClick={() => setShowAiPanel(!showAiPanel)}
                  className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <div className="bg-gradient-to-r from-purple-500 to-pink-500 rounded-lg p-1">
                      <Sparkles className="h-3.5 w-3.5 text-white" />
                    </div>
                    Generate caption with AI
                  </div>
                  {showAiPanel ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>

                {showAiPanel && (
                  <div className="px-4 pb-4 space-y-3">
                    {/* Quick prompts */}
                    <div className="flex flex-wrap gap-1.5">
                      {AI_PROMPTS.map((p) => (
                        <button
                          key={p}
                          onClick={() => {
                            setAiPrompt(p);
                            handleGenerateCaption(p);
                          }}
                          disabled={aiGenerating}
                          className={cn(
                            "text-xs px-3 py-1.5 rounded-full border transition-all",
                            "border-border hover:border-primary hover:text-primary hover:bg-primary/5",
                            "disabled:opacity-50 disabled:cursor-not-allowed"
                          )}
                        >
                          {p.replace("Generate a ", "").replace("Write a ", "").replace("Create a ", "")}
                        </button>
                      ))}
                    </div>

                    {/* Custom prompt */}
                    <div className="flex gap-2">
                      <Textarea
                        placeholder="Or describe your post for a custom caption..."
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        className="flex-1 min-h-[60px] text-sm resize-none rounded-xl border-border focus-visible:ring-1 focus-visible:ring-primary"
                        disabled={aiGenerating}
                      />
                    </div>

                    <Button
                      onClick={() => handleGenerateCaption()}
                      disabled={!aiPrompt.trim() || aiGenerating}
                      className="w-full rounded-xl font-semibold"
                      variant="default"
                    >
                      {aiGenerating ? (
                        <span className="flex items-center gap-2">
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          Generating...
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4" />
                          Generate caption
                        </span>
                      )}
                    </Button>

                    {caption && (
                      <button
                        onClick={() => handleGenerateCaption()}
                        disabled={!aiPrompt.trim() || aiGenerating}
                        className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors py-1"
                      >
                        ↻ Regenerate
                      </button>
                    )}

                    <p className="text-[10px] text-muted-foreground text-center">
                      Powered by GROQ · llama-3.1-8b
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
