import { useState } from "react";
import { useGetFeed, useGetStoriesFeed } from "@workspace/api-client-react";
import type { Post } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { PostCard } from "@/components/post-card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { AnimatePresence } from "framer-motion";
import { StoryViewer } from "@/components/StoryViewer";
import { StoryCreator } from "@/components/StoryCreator";
import { useAuth } from "@/lib/auth";
import { Plus } from "lucide-react";

export default function Home() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: feedData, isLoading: feedLoading } = useGetFeed();
  const { data: storiesData, isLoading: storiesLoading } = useGetStoriesFeed();

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerUserIdx, setViewerUserIdx] = useState(0);
  const [creatorOpen, setCreatorOpen] = useState(false);

  const openViewer = (idx: number) => {
    setViewerUserIdx(idx);
    setViewerOpen(true);
  };

  const handleStorySuccess = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/stories/feed"] });
  };

  return (
    <>
      <div className="max-w-2xl mx-auto w-full pt-4 pb-20 md:pb-8">
        {/* Stories row */}
        {!storiesLoading && (
          <div className="mb-6 bg-card border-b sm:border border-border sm:rounded-lg p-4">
            <ScrollArea className="w-full whitespace-nowrap">
              <div className="flex w-max space-x-4">

                {/* Add Story button */}
                <button
                  onClick={() => setCreatorOpen(true)}
                  className="flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <div className="relative">
                    <Avatar className="h-16 w-16 border-2 border-dashed border-border group-hover:border-primary transition-colors">
                      <AvatarImage src={user?.avatarUrl ?? undefined} />
                      <AvatarFallback className="text-sm font-semibold">
                        {user?.username?.[0]?.toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center border-2 border-background">
                      <Plus size={11} className="text-primary-foreground" strokeWidth={3} />
                    </div>
                  </div>
                  <span className="text-xs max-w-[70px] truncate text-muted-foreground">Your story</span>
                </button>

                {/* Users' stories */}
                {storiesData?.map((userStory: (typeof storiesData)[0], idx: number) => (
                  <button
                    key={userStory.user.id}
                    onClick={() => openViewer(idx)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <div className={cn(
                      "p-[2px] rounded-full",
                      userStory.hasUnviewed
                        ? "bg-gradient-to-tr from-yellow-400 to-fuchsia-600"
                        : "bg-border"
                    )}>
                      <Avatar className="h-16 w-16 border-2 border-background">
                        <AvatarImage src={userStory.user.avatarUrl ?? undefined} />
                        <AvatarFallback className="text-sm font-semibold">
                          {userStory.user.username[0].toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </div>
                    <span className="text-xs max-w-[70px] truncate">{userStory.user.username}</span>
                  </button>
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

      {/* Story Viewer overlay */}
      <AnimatePresence>
        {viewerOpen && storiesData && storiesData.length > 0 && (
          <StoryViewer
            userStories={storiesData}
            initialUserIndex={viewerUserIdx}
            onClose={() => setViewerOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Story Creator overlay */}
      <AnimatePresence>
        {creatorOpen && (
          <StoryCreator
            onClose={() => setCreatorOpen(false)}
            onSuccess={handleStorySuccess}
          />
        )}
      </AnimatePresence>
    </>
  );
}
