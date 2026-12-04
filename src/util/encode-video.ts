import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { QueueEntry2 } from "../model";

let ffmpegInstance: FFmpeg | null = null;

const MICROS_PER_SECOND = 1_000_000;
const MAX_FPS = 60;

interface TimelineEntry {
  asset: QueueEntry2;
  frameIndex: number;
  endUs: number;
  keyFrame: boolean;
}

function frameDurationInMs(frame: QueueEntry2["frames"][number], asset: QueueEntry2): number {
  // still images use the whole asset duration; gif frames use their delay scaled by speed
  return frame.delayInMs === -1 ? asset.duration * 1000 : frame.delayInMs / 2 ** asset.speed;
}

// pick a rate that fits the shortest scaled frame, capped at 60
function deriveFps(assets: QueueEntry2[]): number {
  let shortest = Infinity;
  for (const asset of assets) {
    for (const frame of asset.frames) {
      const duration = frameDurationInMs(frame, asset);
      // zero delays cannot define a frame rate
      if (duration > 0) {
        shortest = Math.min(shortest, duration);
      }
    }
  }

  // no positive durations means there is no rate to derive, so use a fixed fallback
  if (!Number.isFinite(shortest)) {
    return 30;
  }
  return Math.min(MAX_FPS, Math.max(1, Math.ceil(1000 / shortest)));
}

// flatten every asset's looping frames into one ordered list with absolute end times
function buildTimeline(assets: QueueEntry2[]): { entries: TimelineEntry[]; durationUs: number } {
  const entries: TimelineEntry[] = [];
  let cursorUs = 0; // end time of the last entry

  for (const asset of assets) {
    const targetUs = asset.duration * MICROS_PER_SECOND;
    // skip assets with no frames or no playback time
    if (asset.frames.length === 0 || targetUs <= 0) {
      continue;
    }

    let assetUs = 0; // time emitted for this asset so far
    let frameIndex = 0;

    // loop the frames until the asset duration is filled; the last frame may overrun
    while (assetUs < targetUs) {
      const frameDurationMs = frameDurationInMs(asset.frames[frameIndex], asset);
      // use whole microseconds and never emit a zero-length frame
      const frameDurationUs = Math.max(1, Math.round(frameDurationMs * 1000));

      entries.push({
        asset,
        frameIndex,
        endUs: cursorUs + frameDurationUs,
        keyFrame: frameIndex === 0, // first frame of each loop is independently decodable
      });

      cursorUs += frameDurationUs;
      assetUs += frameDurationUs;
      frameIndex = (frameIndex + 1) % asset.frames.length; // wrap to restart the loop
    }
  }

  return { entries, durationUs: cursorUs };
}

async function getFfmpeg() {
  if (ffmpegInstance) {
    return ffmpegInstance;
  }

  // 1.10MB gzipped, total 2.89MB
  const hash = "d08d877ed3e78b1d05f9edee9ad42a31d1dbb34c";
  const cdnUrl = `https://cdn.jsdelivr.net/gh/altbdoor/ffmpeg-wasm-custom@${hash}/esm`;

  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  ffmpegInstance = new FFmpeg();

  await ffmpegInstance.load({
    coreURL: `${cdnUrl}/ffmpeg-core.js`,
    wasmURL: `${cdnUrl}/ffmpeg-core.wasm`,
  });
  return ffmpegInstance;
}

export async function encodeVideo(
  assets: QueueEntry2[],
  resizeFactor: number,
  useFfmpeg: boolean,
  rotation: number,
): Promise<Blob> {
  // every frame uses the first asset's dimensions
  const sourceW = assets[0].width;
  const sourceH = assets[0].height;

  // scale down, then round down to even numbers because h264 needs even dimensions
  let targetW = Math.floor(sourceW * resizeFactor);
  let targetH = Math.floor(sourceH * resizeFactor);

  targetW = targetW % 2 === 0 ? targetW : targetW - 1;
  targetH = targetH % 2 === 0 ? targetH : targetH - 1;

  // fixed output grid: one frame every slotUs microseconds
  const fps = deriveFps(assets);
  const slotUs = Math.round(MICROS_PER_SECOND / fps);

  // source-size canvas holds the decoded frame; multiplied canvas is what we encode
  const multipliedCanvas = new OffscreenCanvas(targetW, targetH);
  const multipliedCtx = multipliedCanvas.getContext("2d")!;
  multipliedCtx.imageSmoothingEnabled = false;

  const originalCanvas = new OffscreenCanvas(sourceW, sourceH);
  const originalCtx = originalCanvas.getContext("2d")!;
  originalCtx.imageSmoothingEnabled = false;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: "avc",
      width: multipliedCanvas.width,
      height: multipliedCanvas.height,
      rotation: rotation as 90,
      frameRate: fps,
    },
    fastStart: "in-memory",
  });

  const pixels = targetW * targetH;

  // level 3.0: 414,720px, 3.1: 921,600px, 4.0: 2,097,152px
  const codecLevel = pixels <= 414_720 ? "1E" : pixels <= 921_600 ? "1F" : "28";

  const encoderConfig: VideoEncoderConfig = {
    codec: `avc1.42E0${codecLevel}`,
    width: targetW,
    height: targetH,
    bitrate: 64_000_000,
    framerate: fps,
  };

  const { supported } = await VideoEncoder.isConfigSupported(encoderConfig);
  if (!supported) {
    console.error(encoderConfig);
    throw new Error("VideoEncoder config not supported");
  }

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = new Error(`VideoEncoder error: ${String(err)}`);
    },
  });

  try {
    encoder.configure(encoderConfig);

    const { entries, durationUs } = buildTimeline(assets);
    // ceil keeps the last, partly covered slot instead of truncating the final frame
    const totalSlots = Math.ceil(durationUs / slotUs);

    let entryIdx = 0; // walks the timeline in order
    let cachedEntryIdx = -1; // last entry whose ImageData was built
    let imageData: ImageData | null = null;

    // every slot has the same timestamp delta and duration, so the output is cfr
    for (let slot = 0; slot < totalSlots; slot++) {
      const timestampUs = slot * slotUs;
      // advance to the logical frame covering this slot
      while (entryIdx < entries.length - 1 && timestampUs >= entries[entryIdx].endUs) {
        entryIdx++;
      }

      const entry = entries[entryIdx];
      const newEntry = entryIdx !== cachedEntryIdx;
      if (newEntry) {
        // build ImageData only when the logical frame changes
        const frame = entry.asset.frames[entry.frameIndex];
        imageData = new ImageData(
          frame.data as ImageDataArray,
          entry.asset.width,
          entry.asset.height,
        );
        cachedEntryIdx = entryIdx;
      }

      // draw at source size, then scale into the encoded canvas
      originalCtx.clearRect(0, 0, originalCanvas.width, originalCanvas.height);
      originalCtx.putImageData(imageData!, 0, 0);

      multipliedCtx.clearRect(0, 0, multipliedCanvas.width, multipliedCanvas.height);
      multipliedCtx.drawImage(
        originalCanvas,
        0,
        0,
        originalCanvas.width * resizeFactor,
        originalCanvas.height * resizeFactor,
      );

      // fixed duration keeps timestamps evenly spaced
      const vf = new VideoFrame(multipliedCanvas, {
        timestamp: timestampUs,
        duration: slotUs,
      });

      // keyframe only on the first slot of a loop start
      encoder.encode(vf, { keyFrame: newEntry && entry.keyFrame });
      vf.close();

      // surface async encoder failures
      if (encoderError) {
        throw encoderError;
      }
    }

    // finalize all video
    await encoder.flush();
    if (encoderError) {
      throw encoderError;
    }

    muxer.finalize();
    const { buffer } = muxer.target;

    if (!useFfmpeg) {
      const blob = new Blob([buffer], { type: "video/mp4" });
      return blob;
    }

    const ffmpeg = await getFfmpeg();
    await ffmpeg.writeFile("input.mp4", new Uint8Array(buffer));

    // visually lossless reencoding
    const exitCode = await ffmpeg.exec([
      "-fflags",
      "+genpts",
      "-i",
      "input.mp4",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      "output.mp4",
    ]);

    if (exitCode !== 0) {
      throw new Error(`ffmpeg re-encode failed (exit ${exitCode})`);
    }

    const outputBytes = (await ffmpeg.readFile("output.mp4")) as unknown as ArrayBuffer;
    await Promise.all([ffmpeg.deleteFile("input.mp4"), ffmpeg.deleteFile("output.mp4")]);

    const ffBlob = new Blob([outputBytes], { type: "video/mp4" });
    return ffBlob;
  } finally {
    encoder.close();
  }
}
