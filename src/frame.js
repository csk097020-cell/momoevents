// Draws event frames onto a canvas. One renderer for previews, photos and videos,
// so what the host designs is exactly what guests' momentos get.

export const W = 1080, H = 1344, M = 60, S = W - 2 * M; // photo window: M,M,S,S

export const SWATCH = [["#FFFDF7","#303127"],["#F7E3EC","#7A2E55"],["#F6F0DF","#5D6049"],["#E3E8D3","#4C5C38"],["#E5F3F4","#1F5F70"],["#EEE8F2","#6652A0"],["#2E2440","#F3E3B5"]];
export const PATTERNS = { none: "Plain", stripes: "Stripes", checks: "Checks" };
export const FONTS = {
  fraunces: ["Elegant", "italic 500 16px Fraunces, serif"],
  playfair: ["Classic", "700 17px 'Playfair Display', serif"],
  vibes: ["Script", "400 25px 'Great Vibes', cursive"],
  caveat: ["Handwritten", "600 21px Caveat, cursive"],
  marker: ["Marker", "400 17px 'Permanent Marker', cursive"],
  work: ["Modern", "700 15px 'Work Sans', sans-serif"],
  nunito: ["Rounded", "800 16px Nunito, sans-serif"],
  anton: ["Bold", "400 19px Anton, sans-serif"],
  abril: ["Retro", "400 18px 'Abril Fatface', serif"],
  elite: ["Typewriter", "400 16px 'Special Elite', monospace"],
};
export const INKS = ["#303127","#FFFDF7","#7A2E55","#C24E8A","#7A5A12","#4C5C38","#1F5F70","#6652A0"];
export const READY = { custom: "Design my own", classic: "Classic MoMo", garden: "Garden party" };

export const fontAt = (css, k) => css.replace(/(\d+)px/, (_, n) => Math.round(n * k) + "px");

export function defaultFrame() {
  return { style: "custom", bg: 0, pattern: "none", font: "caveat", ink: "", title: null, line2: "", dateText: null, img: null };
}

export const fmtDate = d => { const x = new Date(d + "T12:00"); return isNaN(x) ? "" : x.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };

// the three wording rows: [title, extra line, date]
export function wording(fr, ev) {
  if (fr.style !== "custom") return [ev.name, "", fmtDate(ev.start_date)];
  return [fr.title == null ? ev.name : fr.title, fr.line2 || "", fr.dateText == null ? fmtDate(ev.start_date) : fr.dateText];
}

const imgCache = new Map();
export function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise(r => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => r(im); im.onerror = () => r(null); im.src = src; });
  imgCache.set(src, p);
  return p;
}

export async function fontsReady(fr) {
  try {
    const css = fr.style === "custom" ? (FONTS[fr.font] || FONTS.fraunces)[1] : FONTS.fraunces[1];
    await Promise.all([document.fonts.load(fontAt(css, 3.2)), document.fonts.load("600 30px 'Work Sans'")]);
  } catch (e) {}
}

// cover-fit a source into a box
export function cover(x, src, X, Y, w, h) {
  const sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height;
  if (!sw || !sh) return;
  const r = Math.max(w / sw, h / sh), iw = sw * r, ih = sh * r;
  x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.drawImage(src, X + (w - iw) / 2, Y + (h - ih) / 2, iw, ih); x.restore();
}

// Frame overlay at 1080×1344 with a transparent photo window.
export async function makeOverlay(fr, ev) {
  await fontsReady(fr);
  const art = fr.style === "custom" && fr.img ? await loadImg(fr.img) : null;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  if (fr.style === "confetti") fr = { ...fr, style: "classic" };   // retired frame
  const cu = fr.style === "custom", pattern = fr.pattern === "dots" ? "none" : fr.pattern;
  const [cbg, cink] = SWATCH[fr.bg] || SWATCH[0];
  x.fillStyle = cu ? cbg : fr.style === "garden" ? "#E3E8D3" : "#FFFDF7";
  x.fillRect(0, 0, W, H);
  if (art) cover(x, art, 0, 0, W, H);
  else if (cu && pattern === "stripes") {
    x.strokeStyle = cink + "22"; x.lineWidth = 10;
    for (let k = -H; k < W; k += 40) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + H, H); x.stroke(); }
  } else if (cu && pattern === "checks") {
    x.fillStyle = cink + "14";
    for (let yy = 0; yy < H; yy += 60) for (let xx = 0; xx < W; xx += 60) if (((xx + yy) / 60) % 2 === 0) x.fillRect(xx, yy, 30, 30), x.fillRect(xx + 30, yy + 30, 30, 30);
  }
  if (fr.style === "garden") {
    x.fillStyle = "#7E9461";
    for (const [cx, cy] of [[40, 40], [W - 40, H - 230]]) {
      x.beginPath(); x.ellipse(cx, cy, 70, 26, .6, 0, 7); x.fill();
      x.beginPath(); x.ellipse(cx, cy, 26, 70, .6, 0, 7); x.fill();
    }
  }
  // wording strip
  const classic = fr.style === "classic";
  const ink = cu ? (fr.ink || cink) : fr.style === "garden" ? "#4C5C38" : "#303127";
  const [t1, t2, t3] = wording(fr, ev);
  x.fillStyle = ink; x.textBaseline = "alphabetic";
  let y = M + S + 92;
  if (t1) {
    x.font = cu ? fontAt((FONTS[fr.font] || FONTS.fraunces)[1], 3.2) : classic ? "700 54px 'Work Sans', sans-serif" : "italic 500 52px Fraunces, serif";
    x.fillText(t1, M + 6, y, S - 12); y += 50;
  } else y -= 8;
  x.globalAlpha = cu ? .85 : 1; x.font = classic ? "500 32px 'Work Sans', sans-serif" : "600 30px 'Work Sans', sans-serif";
  if (classic) x.fillStyle = "#85816E";
  for (const t of [t2, t3]) if (t) { x.fillText(t, M + 6, y, S - 12); y += 46; }
  x.globalAlpha = 1;
  x.clearRect(M, M, S, S); // the window
  // soft inner shadow so the photo sits in the frame like a print (same as the MoMo app's frames)
  x.lineWidth = 1;
  for (let i = 0; i < 14; i++) { const f = 1 - i / 14; x.strokeStyle = `rgba(48,49,39,${0.2 * f * f})`; x.strokeRect(M + i + .5, M + i + .5, S - 2 * i - 1, S - 2 * i - 1); }
  for (let i = 0; i < 10; i++) { const f = 1 - i / 10; x.strokeStyle = `rgba(48,49,39,${0.12 * f * f})`; x.beginPath(); x.moveTo(M, M + i + .5); x.lineTo(M + S, M + i + .5); x.stroke(); }
  return c;
}

// Draw a full framed picture: media (img/video/canvas) in the window, overlay on top.
export function compose(ctx, media, overlay, w = W, h = H) {
  const k = w / W;
  ctx.fillStyle = "#cfcabb"; ctx.fillRect(M * k, M * k, S * k, S * k);
  if (media) cover(ctx, media, M * k, M * k, S * k, S * k);
  ctx.drawImage(overlay, 0, 0, w, h);
}

// Blank template a host can decorate in Canva, Procreate, etc.
export function makeTemplate() {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, W, H);
  x.strokeStyle = "#F2C9DD"; x.lineWidth = 3;
  for (let k = -H; k < W; k += 34) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + H, H); x.stroke(); }
  x.fillStyle = "#D9D6CF"; x.fillRect(M, M, S, S);
  x.fillStyle = "#FFFFFF"; x.fillRect(M, M + S + 20, S, H - M - S - 50);
  x.setLineDash([16, 12]); x.strokeStyle = "#B9AEDB"; x.lineWidth = 3;
  x.strokeRect(M, M, S, S); x.strokeRect(M, M + S + 20, S, H - M - S - 50); x.setLineDash([]);
  x.textAlign = "center"; x.fillStyle = "#6B6656";
  x.font = "700 44px 'Work Sans', sans-serif"; x.fillText("Photo or video shows here", W / 2, M + S / 2 - 10);
  x.font = "500 30px 'Work Sans', sans-serif"; x.fillText("Keep this window clear", W / 2, M + S / 2 + 40);
  x.fillText("Your wording goes in this strip", W / 2, M + S + 140);
  return c;
}

// sample scene for previews
const SC = (a, b, extra) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/>${extra}</svg>`);
export const SAMPLE = SC("#F6D9A8", "#E9A86F", '<g fill="#FFF7E6" stroke="#B9874A" stroke-width="3"><path d="M95 90 L135 90 L128 160 Q115 170 102 160Z"/><path d="M170 90 L210 90 L203 160 Q190 170 177 160Z"/></g><rect x="112" y="165" width="6" height="60" fill="#B9874A"/><rect x="187" y="165" width="6" height="60" fill="#B9874A"/><g fill="#F3C969"><circle cx="150" cy="70" r="5"/><circle cx="165" cy="55" r="4"/><circle cx="138" cy="52" r="3"/></g>');

// Render a preview of the frame (with a sample or chosen photo) into a <canvas>
export async function preview(canvas, fr, ev, photoSrc) {
  const ov = await makeOverlay(fr, ev);
  const im = await loadImg(photoSrc || SAMPLE);
  canvas.width = W / 2; canvas.height = H / 2;
  compose(canvas.getContext("2d"), im, ov, W / 2, H / 2);
}
