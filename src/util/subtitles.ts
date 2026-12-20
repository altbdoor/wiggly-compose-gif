import type { SubtitleEntry } from "../model";
import { create, revoke } from "./blob-url-manager";

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function formatTimestamp(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = Math.floor(ms % 1000);

  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(millis, 3)}`;
}

export function generateFile(entries: SubtitleEntry[]): void {
  let cursorMs = 0;
  let index = 1;

  const blocks: string[] = [];

  for (const entry of entries) {
    const durationMs = Math.round(entry.duration * 1000);
    const text = entry.text.replace(/\r\n/g, "\n").trim();

    if (text && durationMs > 0) {
      blocks.push(
        [
          index,
          `${formatTimestamp(cursorMs)} --> ${formatTimestamp(cursorMs + durationMs)}`,
          text,
          "",
        ].join("\n"),
      );

      index += 1;
    }

    cursorMs += durationMs;
  }

  const blob = new Blob([blocks.join("\n")], { type: "application/x-subrip" });
  const url = create(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "subtitles.srt";
  anchor.click();
  setTimeout(() => revoke(url), 0);
}
