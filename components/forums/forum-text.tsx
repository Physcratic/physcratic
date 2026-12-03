import { renderForumText } from "@/lib/forums-math";

export function ForumText({ value }: { value: string }) {
  return (
    <div className="min-w-0 space-y-2 text-sm leading-6">
      {renderForumText(value).map((part, index) => {
        if (part.kind === "math") {
          return (
            <div
              key={index}
              role="group"
              aria-label="Equation"
              tabIndex={0}
              className="max-w-full overflow-x-auto rounded-sm px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_.katex-display]:my-2"
              dangerouslySetInnerHTML={{ __html: part.value }}
            />
          );
        }
        if (part.kind === "unavailable") {
          return (
            <div key={index} className="space-y-1 border-l-2 border-ring pl-3">
              <p className="text-muted-foreground">Equation could not be rendered.</p>
              {part.value && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{part.value}</p>}
            </div>
          );
        }
        if (part.kind === "truncated") {
          return <p key={index} className="text-muted-foreground">Text was shortened.</p>;
        }
        const text = part.value.trim();
        return text && <p key={index} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>;
      })}
    </div>
  );
}
