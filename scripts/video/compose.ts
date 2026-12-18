/**
 * Put the clips together: title, the app scenes, the off-screen list, the end.
 *
 * Each clip keeps its own length and speed. Nothing here trims a slow moment
 * out of the middle of a take -- if a draft took eleven seconds to stream,
 * eleven seconds is what the video shows.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = process.argv[2] ?? "scripts/video/out";
const CLIPS = join(DIR, "clips");
const CH = join(DIR, "chrome");
const WORK = join(DIR, "seg");
const OUT = join(DIR, "hueman-live-demo.mp4");

const W = 1920, H = 1080;
const VW = 1392, VH = 870, VX = (W - VW) / 2, VY = 30;
const BAR_Y = 930;
const INK = "0x08080A";

const ff = (args: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

/** A still card, held for `secs`, as its own segment. */
function cardSeg(png: string, secs: number, out: string): void {
  ff(["-loop", "1", "-t", String(secs), "-i", png,
      "-vf", `scale=${W}:${H},format=yuv420p,fade=t=in:st=0:d=0.5,fade=t=out:st=${(secs - 0.6).toFixed(2)}:d=0.6`,
      "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20", out]);
}

/** A recorded clip, placed on the page with its caption strip beneath it. */
function clipSeg(webm: string, strip: string, out: string): void {
  ff(["-i", webm, "-i", strip,
      "-filter_complex",
      `color=c=${INK}:s=${W}x${H}:r=30[bg];` +
      `[0:v]scale=${VW}:${VH}:force_original_aspect_ratio=decrease,fps=30[v];` +
      `[bg][v]overlay=${VX}:${VY}:shortest=1[a];` +
      `[a][1:v]overlay=0:${BAR_Y}[b];` +
      `[b]fade=t=in:st=0:d=0.4,format=yuv420p[o]`,
      "-map", "[o]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", out]);
}

interface Clip { file: string; task: string; title: string }

function main(): void {
  mkdirSync(WORK, { recursive: true });
  const read = (f: string): Clip[] =>
    existsSync(join(CLIPS, f)) ? (JSON.parse(readFileSync(join(CLIPS, f), "utf8")) as Clip[]) : [];
  const app = read("clips.json");
  if (!app.length) throw new Error("no clips to compose");

  const order: string[] = [];
  // Names, not paths: the concat demuxer resolves each entry against the
  // list file's own directory, and absolute Windows paths with spaces in them
  // do not survive the trip.
  const add = (name: string) => order.push(name);

  cardSeg(join(CH, "title.png"), 4.5, join(WORK, "00.mp4"));
  add("00.mp4");

  let n = 1;
  const place = (list: Clip[]) => {
    for (const c of list) {
      const seg = `${String(n).padStart(2, "0")}.mp4`;
      console.log(`  ${c.file}  ${c.title}`);
      clipSeg(join(CLIPS, c.file), join(CH, c.file.replace(".webm", ".png")), join(WORK, seg));
      add(seg);
      n++;
    }
  };
  place(app);

  // The work with no screen is listed, not filmed. Held long enough to read
  // three rows without pausing: a card is only as useful as the time it is up.
  const next = () => `${String(n).padStart(2, "0")}.mp4`;
  const hold = (png: string, secs: number) => {
    const seg = next();
    cardSeg(join(CH, png), secs, join(WORK, seg));
    add(seg);
    n++;
  };
  if (existsSync(join(CH, "mid.png"))) hold("mid.png", 4.5);
  for (let i = 1; existsSync(join(CH, `ledger-${i}.png`)); i++) hold(`ledger-${i}.png`, 9.5);
  const endSeg = `${String(n).padStart(2, "0")}.mp4`;
  cardSeg(join(CH, "end.png"), 5.5, join(WORK, endSeg));
  add(endSeg);

  const list = join(WORK, "list.txt");
  writeFileSync(list, order.map((f) => `file '${f}'`).join("\n"));
  ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", OUT]);

  const dur = execFileSync("ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", OUT]).toString().trim();
  console.log(`\n${OUT}  ${Number(dur).toFixed(1)}s`);
}
main();
