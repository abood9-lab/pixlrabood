import { useRoute } from "wouter";
import { useGetUserProfile, useGetUserPosts, useFollowUser, useUnfollowUser } from "@workspace/api-client-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Heart, MessageCircle, Settings, Grid, Bookmark } from "lucide-react";
import { Link } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQueryClient } from "@tanstack/react-query";
import { getGetUserProfileQueryKey } from "@workspace/api-client-react";

export default function Profile() {
  const [, params] = useRoute("/profile/:username");
  const username = params?.username || "";
  const queryClient = useQueryClient();

  const { data: profile, isLoading: profileLoading } = useGetUserProfile(username);
  const { data: postsData, isLoading: postsLoading } = useGetUserPosts(username);
  const followMutation = useFollowUser();
  const unfollowMutation = useUnfollowUser();

  const handleFollowToggle = async () => {
    if (!profile) return;
    try {
      if (profile.isFollowing) {
        await unfollowMutation.mutateAsync({ username });
      } else {
        await followMutation.mutateAsync({ username });
      }
      queryClient.invalidateQueries({ queryKey: getGetUserProfileQueryKey(username) });
    } catch (e) {
      console.error(e);
    }
  };

  if (profileLoading) return <div className="text-center p-8 text-muted-foreground">Loading profile...</div>;
  if (!profile) return <div className="text-center p-8">Profile not found</div>;

  return (
    <div className="max-w-4xl mx-auto w-full pt-4 pb-20 md:pb-8 sm:px-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-12 p-4 sm:p-8 border-b border-border">
        <Avatar className="w-24 h-24 sm:w-36 sm:h-36">
          <AvatarImage src={profile.avatarUrl || undefined} />
          <AvatarFallback className="text-4xl">{profile.username[0].toUpperCase()}</AvatarFallback>
        </Avatar>
        
        <div className="flex-1 flex flex-col items-center sm:items-start gap-4 w-full">
          <div className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
            <h2 className="text-xl font-semibold">{profile.username}</h2>
            {profile.isMe ? (
              <div className="flex items-center gap-2">
                <Button variant="secondary" asChild className="h-8 px-4 font-semibold text-sm">
                  <Link href="/settings">Edit Profile</Link>
                </Button>
                <Button variant="ghost" size="icon" asChild>
                  <Link href="/settings"><Settings className="w-5 h-5" /></Link>
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button 
                  onClick={handleFollowToggle}
                  variant={profile.isFollowing ? "secondary" : "default"}
                  className="h-8 px-6 font-semibold text-sm w-full sm:w-auto"
                >
                  {profile.isFollowing ? "Following" : "Follow"}
                </Button>
                <Button variant="secondary" asChild className="h-8 px-4 font-semibold text-sm w-full sm:w-auto">
                  <Link href={`/messages`}>Message</Link>
                </Button>
              </div>
            )}
          </div>
          
          <div className="flex items-center gap-6 sm:gap-10 text-sm">
            <div><span className="font-semibold">{profile.postsCount}</span> posts</div>
            <div><span className="font-semibold">{profile.followersCount}</span> followers</div>
            <div><span className="font-semibold">{profile.followingCount}</span> following</div>
          </div>
          
          <div className="text-sm text-center sm:text-left">
            <div className="font-semibold">{profile.fullName}</div>
            <div className="whitespace-pre-wrap mt-1">{profile.bio}</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="posts" className="w-full">
        <TabsList className="w-full justify-center h-12 bg-transparent border-b border-border rounded-none p-0">
          <TabsTrigger value="posts" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-t-2 data-[state=active]:border-foreground rounded-none px-6 h-full font-semibold uppercase tracking-widest text-xs gap-2 text-muted-foreground data-[state=active]:text-foreground">
            <Grid className="w-4 h-4" /> Posts
          </TabsTrigger>
          {profile.isMe && (
            <TabsTrigger value="saved" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-t-2 data-[state=active]:border-foreground rounded-none px-6 h-full font-semibold uppercase tracking-widest text-xs gap-2 text-muted-foreground data-[state=active]:text-foreground">
              <Bookmark className="w-4 h-4" /> Saved
            </TabsTrigger>
          )}
        </TabsList>
        
        <TabsContent value="posts" className="mt-0">
          <div className="grid grid-cols-3 gap-1 sm:gap-2">
            {postsLoading ? (
              <div className="col-span-3 text-center p-8 text-muted-foreground">Loading posts...</div>
            ) : postsData?.posts?.map((post) => (
              <Link key={post.id} href={`/post/${post.id}`}>
                <div className="relative aspect-square group cursor-pointer bg-secondary overflow-hidden">
                  {post.mediaType === "video" ? (
                    <video src={post.mediaUrl} className="w-full h-full object-cover" />
                  ) : (
                    <img src={post.mediaUrl} alt="" className="w-full h-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-6 text-white font-semibold">
                    <div className="flex items-center gap-2">
                      <Heart className="w-5 h-5 fill-white" />
                      <span>{post.likesCount}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-5 h-5 fill-white" />
                      <span>{post.commentsCount}</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="saved">
          <div className="text-center p-12 text-muted-foreground">Only you can see what you've saved</div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
