import Link from "next/link";

export type Md = { text: string; href: string };

/** Render the one approved markdown link shape `[text](href)` in an approved copy string. */
export function inlineLinks(text: string): Array<string | Md> {
  const parts: Array<string | Md> = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > i) parts.push(text.slice(i, m.index));
    parts.push({ text: m[1], href: m[2] });
    i = m.index + m[0].length;
  }
  if (i < text.length) parts.push(text.slice(i));
  return parts;
}

export function Copy({ text }: { text: string }) {
  return (
    <>
      {inlineLinks(text).map((part, i) =>
        typeof part === "string" ? part : (
          <Link key={i} href={part.href}>{part.text}</Link>
        )
      )}
    </>
  );
}
