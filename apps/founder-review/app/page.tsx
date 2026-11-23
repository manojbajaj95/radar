import { AppHeader } from "@/components/app-header";
import { ReviewChat } from "@/components/review-chat";

export default function Home() {
  return (
    <div className="flex h-dvh flex-col bg-[#f7f7f3] text-[#20271e]">
      <AppHeader active="/" />
      <ReviewChat />
    </div>
  );
}
