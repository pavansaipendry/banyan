"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";

// Smooth, Claude-style streaming: the displayed text catches up to the
// received buffer at a steady per-frame rate (instead of jumping in bursty
// network chunks), with a blinking caret while it's still typing.
export default function StreamingMarkdown({
  content,
  streaming,
}: {
  content: string;
  streaming: boolean;
}) {
  const [shown, setShown] = useState(streaming ? 0 : content.length);
  const contentRef = useRef(content);
  contentRef.current = content;

  useEffect(() => {
    if (!streaming) {
      setShown(content.length);
      return;
    }
    let raf = 0;
    const tick = () => {
      setShown((cur) => {
        const target = contentRef.current.length;
        if (cur >= target) return cur;
        // ease toward the target: faster when far behind, ~1 char min
        const step = Math.max(1, Math.round((target - cur) / 9));
        return Math.min(target, cur + step);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [streaming, content.length]);

  if (streaming && content.length === 0) {
    return (
      <div className="flex gap-1.5 py-2">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    );
  }

  const text = streaming ? content.slice(0, shown) : content;
  const caretVisible = streaming && shown < content.length;

  return (
    <>
      <ReactMarkdown>{text}</ReactMarkdown>
      {caretVisible && <span className="stream-caret" aria-hidden />}
    </>
  );
}
