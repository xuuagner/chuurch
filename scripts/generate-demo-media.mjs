#!/usr/bin/env node
/**
 * Regenerates the looping demo MP4. Requires ffmpeg on PATH.
 * Image memes in public/demo are already committed.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const out = path.resolve("public/demo/video-loop.mp4");
const fontBold = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf";
const fontReg = "/usr/share/fonts/truetype/macos/Inter-Regular.ttf";

const result = spawnSync(
  "ffmpeg",
  [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x050507:s=720x720:d=4:r=30",
    "-f",
    "lavfi",
    "-i",
    "color=c=0xD4D9E2:s=720x10:d=4:r=30",
    "-filter_complex",
    `[0:v]drawbox=x=40:y=40:w=640:h=640:color=0xD4D9E2@0.22:t=2,drawtext=fontfile=${fontBold}:text='LOOPING CHAOS':fontcolor=0xF4F6F9:fontsize=48:x=(w-text_w)/2:y=300,drawtext=fontfile=${fontReg}:text='tap to unmute':fontcolor=0x8D95A5:fontsize=28:x=(w-text_w)/2:y=370,drawtext=fontfile=${fontReg}:text='chuurch':fontcolor=0xD4D9E2:fontsize=24:x=(w-text_w)/2:y=640[base];[base][1:v]overlay=0:'mod(t*180,720)'`,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
    out,
  ],
  { stdio: "inherit" },
);

process.exit(result.status ?? 1);
