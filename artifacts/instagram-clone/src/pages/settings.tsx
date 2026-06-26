import { useState, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { useUpdateMyProfile, useUploadAvatar } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";

export default function Settings() {
  const { user, login: updateAuthContext, token } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const [fullName, setFullName] = useState(user?.fullName || "");
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.bio || "");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateProfileMutation = useUpdateMyProfile();
  const uploadAvatarMutation = useUploadAvatar();

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image too large", description: "Max size is 5MB", variant: "destructive" });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const uploadRes = await uploadAvatarMutation.mutateAsync({
          data: {
            data: reader.result as string,
            mimeType: file.type
          }
        });
        
        // Update the user's avatar locally in context
        if (user && token) {
           updateAuthContext(token, { ...user, avatarUrl: uploadRes.url });
        }
        queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
        
        toast({ title: "Avatar updated" });
      } catch (error: any) {
        toast({ title: "Failed to update avatar", description: error.message, variant: "destructive" });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updatedUser = await updateProfileMutation.mutateAsync({
        data: { fullName, username, bio }
      });
      if (token) {
        updateAuthContext(token, updatedUser);
      }
      toast({ title: "Profile updated successfully" });
    } catch (error: any) {
      toast({ title: "Failed to update profile", description: error.message, variant: "destructive" });
    }
  };

  if (!user) return null;

  return (
    <div className="max-w-2xl mx-auto w-full pt-8 pb-20 md:pb-8 px-4">
      <h1 className="font-semibold text-2xl mb-8">Edit Profile</h1>
      
      <div className="bg-card border border-border rounded-xl p-6 sm:p-8 space-y-8">
        <div className="flex items-center gap-6 p-4 bg-secondary/50 rounded-lg">
          <Avatar className="h-16 w-16">
            <AvatarImage src={user.avatarUrl || undefined} />
            <AvatarFallback>{user.username[0].toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <div className="font-semibold">{user.username}</div>
            <div className="text-sm text-muted-foreground">{user.fullName}</div>
          </div>
          <Button 
            variant="secondary" 
            size="sm" 
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadAvatarMutation.isPending}
          >
            {uploadAvatarMutation.isPending ? "Uploading..." : "Change photo"}
          </Button>
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            accept="image/*" 
            onChange={handleAvatarChange}
          />
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="fullName">Full Name</Label>
            <Input 
              id="fullName" 
              value={fullName} 
              onChange={(e) => setFullName(e.target.value)} 
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input 
              id="username" 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="bio">Bio</Label>
            <Textarea 
              id="bio" 
              value={bio} 
              onChange={(e) => setBio(e.target.value)} 
              className="resize-none"
              rows={4}
            />
            <p className="text-xs text-muted-foreground text-right">{bio.length} / 150</p>
          </div>
          
          <Button 
            type="submit" 
            className="w-full sm:w-auto mt-4" 
            disabled={updateProfileMutation.isPending}
          >
            {updateProfileMutation.isPending ? "Saving..." : "Submit"}
          </Button>
        </form>
      </div>
    </div>
  );
}
