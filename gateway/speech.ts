// A reply read aloud by the agent's voice (`POST /api/audio/speak`, Hermes' TTS): what of it is read, in which pieces,
// and the audio each piece comes back as.

// Hermes synthesizes a piece before it answers: short ones start the reading sooner, and the next is asked for while one plays.
const pieceChars = 600;

/** The text of a reply worth hearing: its code blocks left out (Hermes cleans the rest of the Markdown itself). */
export function spokenText(markdown: string): string {
  return markdown
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1[ \t]*$|(?![\s\S]))/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** `text` in the pieces it is read in: whole paragraphs, then whole sentences, of about `pieceChars` at most. */
export function speechPieces(text: string, max = pieceChars): string[] {
  const pieces: string[] = [];
  let current = "";
  const push = (part: string, joint: string) => {
    if (current && current.length + joint.length + part.length > max) {
      pieces.push(current);
      current = part;
    } else current = current ? `${current}${joint}${part}` : part;
  };
  for (const paragraph of text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (paragraph.length <= max) push(paragraph, "\n\n");
    else for (const sentence of paragraph.match(/[^.!?]+(?:[.!?]+["')\]]*|$)\s*/g) ?? [paragraph]) push(sentence.trim(), " ");
  }
  if (current) pieces.push(current);
  return pieces;
}

/** The audio of a `/api/audio/speak` answer: its bytes and the file extension they play from, `null` when it sent none. */
export function spokenAudioOf(answer: unknown): { bytes: Uint8Array; extension: string } | null {
  const url = (answer as { data_url?: unknown } | null)?.data_url;
  const found = typeof url === "string" ? /^data:audio\/([\w.+-]+)(?:;[^,]*)?;base64,(.+)$/.exec(url) : null;
  if (!found) return null;
  const bytes = new Uint8Array(Buffer.from(found[2], "base64"));
  if (!bytes.length) return null;
  return { bytes, extension: extensionOf[found[1].toLowerCase()] ?? "mp3" };
}

const extensionOf: Record<string, string> = { mpeg: "mp3", mp3: "mp3", ogg: "ogg", wav: "wav", "x-wav": "wav", flac: "flac" };
