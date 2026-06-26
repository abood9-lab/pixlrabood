import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Send, Mic, MicOff, Image, Video, X, Smile } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "./MessageBubble";

interface Props {
  value: string;
  onChange: (val: string) => void;
  onSend: (opts?: { mediaUrl?: string; mediaType?: string }) => void;
  onTypingStart: () => void;
  onTypingStop: () => void;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  editingMsg: ChatMessage | null;
  onCancelEdit: () => void;
  onEditSave: (text: string) => void;
  disabled?: boolean;
  otherUserUsername: string;
  myId: number;
  onUploadComplete?: (url: string, mimeType: string) => void;
}

const BASE_URL = import.meta.env.BASE_URL ?? "/";

/** Convert a MIME type to the enum the API accepts: 'image' | 'video' | 'voice' */
function mimeToMediaType(mime: string): "image" | "video" | "voice" {
  if (mime.startsWith("audio/")) return "voice";
  if (mime.startsWith("video/")) return "video";
  return "image";
}

async function uploadMedia(file: File, token: string): Promise<{ url: string; publicId: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = (reader.result as string).split(",")[1];
        const endpoint = file.type.startsWith("audio") ? "upload-voice" : "upload";
        const resp = await fetch(`${BASE_URL}api/messages/${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ data: base64, mimeType: file.type }),
        });
        if (!resp.ok) {
          const body = await resp.json().catch(() => ({}));
          reject(new Error((body as any).error ?? `Upload failed (${resp.status})`));
        } else {
          resolve(await resp.json());
        }
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Upload failed"));
      }
    };
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

export function MessageInput({
  value, onChange, onSend, onTypingStart, onTypingStop,
  replyTo, onCancelReply,
  editingMsg, onCancelEdit, onEditSave,
  disabled = false,
  otherUserUsername, myId, onUploadComplete,
}: Props) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [mediaPreview, setMediaPreview] = useState<{ url: string; type: string; file: File } | null>(null);
  const [editText, setEditText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (editingMsg) {
      setEditText(editingMsg.text ?? "");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [editingMsg]);

  useEffect(() => {
    if (replyTo) setTimeout(() => inputRef.current?.focus(), 50);
  }, [replyTo]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (editingMsg) {
        onEditSave(editText);
      } else {
        handleSend();
      }
    }
  };

  const handleSend = () => {
    if (mediaPreview) {
      // Upload media then send
      const token = localStorage.getItem("pixlr_token") ?? "";
      setUploadProgress("Uploading...");
      uploadMedia(mediaPreview.file, token)
        .then(result => {
          setUploadProgress(null);
          setMediaPreview(null);
          onSend({ mediaUrl: result.url, mediaType: mimeToMediaType(mediaPreview.type) });
        })
        .catch(() => {
          setUploadProgress("Upload failed");
          setTimeout(() => setUploadProgress(null), 2000);
        });
    } else {
      onSend();
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = e => audioChunksRef.current.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const file = new File([blob], "voice.webm", { type: "audio/webm" });
        const token = localStorage.getItem("pixlr_token") ?? "";
        setUploadProgress("Sending voice...");
        try {
          const result = await uploadMedia(file, token);
          setUploadProgress(null);
          onSend({ mediaUrl: result.url, mediaType: "voice" });
        } catch {
          setUploadProgress("Failed to send voice");
          setTimeout(() => setUploadProgress(null), 2000);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
      onTypingStart(); // show "Recording voice..." indicator
    } catch {
      alert("Microphone access denied");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      onTypingStop();
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      try { mediaRecorderRef.current.stop(); } catch {}
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      onTypingStop();
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setMediaPreview({ url, type: file.type, file });
    e.target.value = "";
  };

  const formatRecording = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  // Recording mode
  if (isRecording) {
    return (
      <div className="px-4 py-3 border-t border-border bg-card">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="text-destructive rounded-full"
            onClick={cancelRecording}
          >
            <X className="w-5 h-5" />
          </Button>
          <div className="flex-1 flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-destructive rounded-full animate-pulse" />
            <span className="text-sm font-medium text-destructive">{formatRecording(recordingSeconds)}</span>
            <span className="text-xs text-muted-foreground">Recording voice...</span>
          </div>
          <Button
            type="button"
            size="icon"
            className="rounded-full bg-primary hover:bg-primary/90"
            onClick={stopRecording}
          >
            <Send className="w-4 h-4 text-primary-foreground" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-3 border-t border-border bg-card shrink-0">
      {/* Edit mode banner */}
      {editingMsg && (
        <div className="flex items-center justify-between mb-2 px-1">
          <div className="flex items-center gap-2 text-xs text-primary">
            <span className="font-medium">Editing message</span>
          </div>
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={onCancelEdit}>Cancel</Button>
        </div>
      )}

      {/* Reply banner */}
      {replyTo && !editingMsg && (
        <div className="flex items-center justify-between mb-2 bg-secondary/60 rounded-xl px-3 py-2">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-medium text-primary mb-0.5">
              Replying to {replyTo.senderId === myId ? "yourself" : otherUserUsername}
            </div>
            <div className="text-xs text-muted-foreground truncate">
              {replyTo.text ?? (replyTo.mediaType ? `[${replyTo.mediaType}]` : "")}
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 ml-2" onClick={onCancelReply}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      )}

      {/* Media preview */}
      {mediaPreview && (
        <div className="mb-2 relative inline-block">
          {mediaPreview.type.startsWith("video") ? (
            <video src={mediaPreview.url} className="h-24 rounded-xl object-cover" />
          ) : (
            <img src={mediaPreview.url} alt="preview" className="h-24 rounded-xl object-cover" />
          )}
          <button
            onClick={() => setMediaPreview(null)}
            className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-white rounded-full flex items-center justify-center text-xs"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {uploadProgress && (
        <div className="text-xs text-muted-foreground mb-2 text-center">{uploadProgress}</div>
      )}

      {/* Edit input */}
      {editingMsg ? (
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={editText}
            onChange={e => setEditText(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 resize-none rounded-2xl bg-secondary border border-border focus:outline-none focus:border-primary/50 px-4 py-2.5 text-sm min-h-[40px] max-h-[120px] leading-relaxed"
            rows={1}
          />
          <Button
            onClick={() => onEditSave(editText)}
            disabled={!editText.trim()}
            className="rounded-full h-10 px-4 text-sm font-medium"
          >
            Save
          </Button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          {/* Media attach */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={handleFileSelect}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
          >
            <Image className="w-5 h-5" />
          </Button>

          {/* Text input */}
          <textarea
            ref={inputRef}
            value={value}
            onChange={e => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message..."
            disabled={disabled}
            className="flex-1 resize-none rounded-full bg-secondary border-transparent focus:outline-none focus:border-border px-5 py-2.5 text-sm min-h-[40px] max-h-[120px] leading-relaxed"
            rows={1}
          />

          {/* Send or mic */}
          {value.trim() || mediaPreview ? (
            <Button
              type="button"
              onClick={handleSend}
              variant="ghost"
              disabled={disabled || !!uploadProgress}
              className="font-bold text-primary shrink-0 px-3 hover:bg-transparent hover:text-primary/80"
            >
              Send
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full shrink-0 text-muted-foreground hover:text-primary"
              onClick={startRecording}
              disabled={disabled}
              title="Hold to record voice"
            >
              <Mic className="w-5 h-5" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
