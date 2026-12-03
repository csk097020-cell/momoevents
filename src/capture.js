// Turns a guest's raw photo or video into a framed momento file.
import { W, H, compose, makeOverlay, loadImg } from "./frame.js";

export const MAX_SECONDS = 10;

export async function framePhoto(file, fr, ev) {
  const url = URL.createObjectURL(file);
  try {
    const [im, ov] = await Promise.all([loadImg(url), makeOverlay(fr, ev)]);
    if (!im) throw new Error("That picture couldn't be opened. Try another one.");
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    compose(c.getContext("2d"), im, ov);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
    if (!blob) throw new Error("That picture couldn't be framed.");
    return { blob, type: "image/jpeg", ext: "jpg", kind: "photo" };
  } finally { URL.revokeObjectURL(url); }
}

function pickType() {
  if (!window.MediaRecorder) return null;
  for (const t of ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"])
    if (MediaRecorder.isTypeSupported(t)) return t;
  return null;
}
export const canFrameVideo = () => !!(pickType() && HTMLCanvasElement.prototype.captureStream);

// Resolves once the video has a decoded picture to draw (or after a short safety wait).
function firstFrame(v) {
  return new Promise(ok => {
    let done = false; const fin = () => { if (!done) { done = true; ok(); } };
    setTimeout(fin, 1500);
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => fin());
    const check = () => { if (done) return; if (v.readyState >= 2 && v.currentTime > 0) fin(); else requestAnimationFrame(check); };
    check();
  });
}

// Plays the video into a canvas with the frame on top and records it: framed, trimmed to 10s, compressed.
// Must be started from a tap (needed for sound on phones).
export async function frameVideo(file, fr, ev, onProgress = () => {}) {
  const type = pickType();
  if (!type || !HTMLCanvasElement.prototype.captureStream) throw new Error("This browser can't frame videos. Try a photo, or open the link in Safari or Chrome.");
  const VW = 720, VH = Math.round(720 * H / W); // 720×896 keeps files small
  const ov = await makeOverlay(fr, ev);
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.src = url; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
  v.setAttribute("playsinline", ""); v.style.cssText = "position:fixed;left:-9999px;width:2px;height:2px";
  document.body.appendChild(v);
  const c = document.createElement("canvas"); c.width = VW; c.height = VH;
  const x = c.getContext("2d");
  let ac, raf, rec;
  try {
    await new Promise((ok, bad) => { v.onloadedmetadata = ok; v.onerror = () => bad(new Error("That video couldn't be opened.")); });
    const len = Math.min(MAX_SECONDS, isFinite(v.duration) && v.duration > 0 ? v.duration : MAX_SECONDS);
    const stream = c.captureStream(30);
    // sound: route the video's audio into the recording without playing it out loud
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
      await ac.resume();
    } catch (e) { v.muted = true; }
    const chunks = [];
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 96_000 });
    rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
    const done = new Promise(r => (rec.onstop = r));
    const draw = () => {
      if (v.readyState >= 2) compose(x, v, ov, VW, VH); // keep the last good picture if the video stalls
      onProgress(Math.min(1, v.currentTime / len));
      if (v.currentTime >= len || v.ended) { if (rec.state === "recording") rec.stop(); return; }
      raf = requestAnimationFrame(draw);
    };
    // Wait for the video's first real picture before recording, so the clip never opens on a blank window.
    await v.play();
    await firstFrame(v);
    compose(x, v, ov, VW, VH);
    const posterP = new Promise(r => c.toBlob(r, "image/jpeg", 0.8)); // still picture shown in the feed until someone taps play
    rec.start(500);
    draw();
    // safety stop
    const guard = setTimeout(() => rec.state === "recording" && rec.stop(), (len + 4) * 1000);
    await done; clearTimeout(guard);
    const blob = new Blob(chunks, { type: type.split(";")[0] });
    if (!blob.size) throw new Error("The video came out empty. Try again.");
    const poster = await posterP.catch(() => null);
    return { blob, poster, type: type.split(";")[0], ext: type.includes("mp4") ? "mp4" : "webm", kind: "video" };
  } finally {
    cancelAnimationFrame(raf); v.pause(); v.remove(); URL.revokeObjectURL(url);
    try { ac && ac.close(); } catch (e) {}
  }
}

// Save a file to the phone: share sheet where possible (Save to Photos), otherwise a download.
export async function saveToPhone(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return "downloaded";
}
