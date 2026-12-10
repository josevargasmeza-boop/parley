import { MessagesSquare } from "lucide-react";
import { EmptyState } from "@/components/ui/misc";

export default function ChatsIndexPage() {
  return (
    <div className="flex h-full items-center justify-center">
      <EmptyState
        icon={<MessagesSquare className="size-6" />}
        title="Pick a conversation"
        description="Choose a chat on the left, or start a new one from Explore."
      />
    </div>
  );
}
