import { useGetFeed, useGetStoriesFeed } from "@workspace/api-client-react";
import { PostCard } from "@/components/post-card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export default function Home() {
  const { data: feedData, isLoading: feedLoading } = useGetFeed();
  const { data: storiesData, isLoading: storiesLoading } = useGetStoriesFeed();

  return (
    <div className="max-w-2xl mx-auto w-full pt-4 pb-20 md:pb-8">
      {/* Stories */}
      {!storiesLoading && storiesData && storiesData.length > 0 && (
        <div className="mb-6 bg-card border-b sm:border border-border sm:rounded-lg p-4">
          <ScrollArea className="w-full whitespace-nowrap">
            <div className="flex w-max space-x-4">
              {storiesData.map((userStory) => (
                <Link 
                  key={userStory.user.id} 
                  href={`/profile/${userStory.user.username}`}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <div className={cn(
                    "p-[2px] rounded-full",
                    userStory.hasUnviewed ? "bg-gradient-to-tr from-yellow-400 to-fuchsia-600" : "bg-border"
                  )}>
                    <Avatar className="h-16 w-16 border-2 border-background">
                      <AvatarImage src={userStory.user.avatarUrl || undefined} />
                      <AvatarFallback>{userStory.user.username[0].toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </div>
                  <span className="text-xs max-w-[70px] truncate">{userStory.user.username}</span>
                </Link>
              ))}
            </div>
            <ScrollBar orientation="horizontal" className="hidden" />
          </ScrollArea>
        </div>
      )}

      {/* Feed */}
      <div className="space-y-4">
        {feedLoading ? (
          <div className="flex justify-center p-8 text-muted-foreground">Loading feed...</div>
        ) : feedData?.posts && feedData.posts.length > 0 ? (
          feedData.posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))
        ) : (
          <div className="text-center p-12 bg-card sm:rounded-lg border border-border">
            <h3 className="text-xl font-semibold mb-2">Welcome to Pixlr</h3>
            <p className="text-muted-foreground mb-4">Follow some users to see their posts here.</p>
            <Link href="/explore" className="text-primary font-semibold hover:underline">
              Explore users
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
