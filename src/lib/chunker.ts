// Paragraph-aware chunking with overlap, tuned for dense documents.
const TARGET = 1200; // chars per chunk (~300 tokens)
const OVERLAP = 200;

export function chunkText(text: string): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (clean.length <= TARGET) return [clean];

  const paragraphs = clean.split(/\n\n+/);
  const chunks: string[] = [];
  let current = "";

  for (const p of paragraphs) {
    if (p.length > TARGET * 1.5) {
      // oversized paragraph: flush current, then split by sentence
      if (current) { chunks.push(current); current = ""; }
      const sentences = p.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [p];
      let buf = "";
      for (const s of sentences) {
        if (buf.length + s.length > TARGET && buf) {
          chunks.push(buf.trim());
          buf = buf.slice(-OVERLAP) + s;
        } else {
          buf += s;
        }
      }
      if (buf.trim()) chunks.push(buf.trim());
    } else if (current.length + p.length + 2 > TARGET && current) {
      chunks.push(current);
      current = current.slice(-OVERLAP) + "\n\n" + p;
    } else {
      current = current ? current + "\n\n" + p : p;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter((c) => c.length > 40);
}
