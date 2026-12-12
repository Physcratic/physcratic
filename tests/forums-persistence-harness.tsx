import { createRoot } from "react-dom/client";
import { ForumWorkspace } from "@/components/forums/forum-workspace";

const root = document.getElementById("root")!;
document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
const postId = location.pathname.split("/")[2];
createRoot(root).render(<main className="mx-auto max-w-3xl px-4 py-6">
  <ForumWorkspace page={postId === "moderation" ? "moderation" : postId ? { postId } : "feed"}
    accountMatch={root.dataset.accountMatch || null} writes />
</main>);
