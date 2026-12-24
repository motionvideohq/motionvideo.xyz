import { pathToFileURL } from "node:url";

import modes from "../src/film/modes.json" with { type: "json" };
import film from "../src/film/shots.json" with { type: "json" };

const MODE_FPS = Object.values(modes).map(({ fps }) => fps);

const SCALES = new Set(["extreme", "macro", "medium", "wide"]);
const onFrame = (time) =>
  Number.isFinite(time) &&
  MODE_FPS.every((fps) => Math.abs(time * fps - Math.round(time * fps)) < 1e-7);
const sameTime = (a, b) => Math.abs(a - b) < 1e-7;
const isPoint = (value) =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
const isText = (value) => typeof value === "string" && value.trim().length > 0;

export function checkFilmPlan(plan, takeIds = plan.shots.map(({ id }) => id)) {
  const { duration, outro, shots } = plan;
  if (
    shots.length === 0 ||
    ![outro.copyAt, outro.logoAt, duration, outro.exit].every(onFrame) ||
    !(0 < outro.copyAt && outro.copyAt < outro.logoAt && outro.logoAt < duration) ||
    !(0 < outro.exit && outro.exit <= outro.copyAt)
  ) {
    throw new Error("Film requires shots, followed by copy and logo on distinct frames");
  }

  const pendingTakes = new Set(takeIds);
  let end = 0;
  for (const shot of shots) {
    if (!pendingTakes.delete(shot.id)) {
      throw new Error(`${shot.id}: duplicate shot or missing capture take`);
    }
    if (!onFrame(shot.start) || !onFrame(shot.seconds) || shot.seconds <= 0 || !sameTime(end, shot.start)) {
      throw new Error(`${shot.id}: shots must tile the timeline on frame boundaries`);
    }
    if (!SCALES.has(shot.scale) || !(Number.isFinite(shot.mag) && shot.mag > 0)) {
      throw new Error(`${shot.id}: invalid camera scale or magnification`);
    }
    if (shot.focus[0]?.at !== 0) {
      throw new Error(`${shot.id}: focus must be defined at the first frame`);
    }
    let lastAt = -1;
    for (const { at, point, selector, text, contains } of shot.focus) {
      const targets = [isPoint(point), isText(selector), isText(text), isText(contains)];
      if (!Number.isFinite(at) || at <= lastAt || at >= shot.seconds || targets.filter(Boolean).length !== 1) {
        throw new Error(`${shot.id}: focus times must increase within the shot and identify one target`);
      }
      lastAt = at;
    }
    end = shot.start + shot.seconds;
  }

  if (pendingTakes.size > 0) {
    throw new Error(`Capture takes absent from the film: ${[...pendingTakes].join(", ")}`);
  }
  if (!sameTime(end, outro.copyAt) || outro.exit > shots.at(-1).seconds) {
    throw new Error("The last shot must end at the copy and contain the exit fade");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkFilmPlan(film);
}
