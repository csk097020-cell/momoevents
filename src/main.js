import "./style.css";
import { createClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { SWATCH, PATTERNS, FONTS, INKS, READY, fontAt, defaultFrame, preview, makeOverlay, makeTemplate, fmtDate } from "./frame.js";
import { framePhoto, frameVideo, canFrameVideo, saveToPhone } from "./capture.js";

// ───────────── setup ─────────────
const hadCode = location.search.includes("code=");
// The project URL and publishable key are public by design (they ship in every visitor's browser).
// Security comes from the database rules in supabase/setup.sql. Never put a secret / service_role key here.
const URL_ = import.meta.env.VITE_SUPABASE_URL || "https://hlcitpnpasjtwiplymiq.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_072R8CzvIMKbVOaAGg-84A_TILyOdZ7";
const sb = URL_ && KEY ? createClient(URL_, KEY, { auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true } }) : null;
const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = { mine: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0114 0v1"/>', cam: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M9 6l1.5-2h3L15 6"/>', feed: '<rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="10" height="8"/><path d="M7 17h7"/>', time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>', flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>', dl: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', chat: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>', up: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M5 20h14"/>' };
const COLORS = ["#D84C9A", "#8A6DC7", "#D2762E", "#3A9AB3", "#5E8C4A", "#B9874A"];
const BRAND = `<div class="brand"><img src="./logo.png" alt=""><b>MOMENTARY MOMENTOS</b><em>EVENTS</em><i>Little moments. Big meaning.</i></div>`;

let session = null;
const uid = () => session?.user?.id || null;
const isHost = () => !!session && !session.user.is_anonymous;
let toastT; function toast(t) { document.querySelector(".toast")?.remove(); const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.appendChild(d); clearTimeout(toastT); toastT = setTimeout(() => d.remove(), 2800); }
function sheet(html) { closeSheet(); const d = document.createElement("div"); d.className = "sheet"; d.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-close]")) closeSheet(); }); document.body.appendChild(d); return d; }
function closeSheet() { document.querySelector(".sheet")?.remove(); }
const errMsg = e => (e && (e.message || e.error_description)) || "Something went wrong. Try again.";

// ───────────── dates & phases ─────────────
const addDays = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const lastDay = e => (e.end_date && e.end_date > e.start_date ? e.end_date : e.start_date);
const fmtDay = d => { const x = new Date(d + "T12:00"); return isNaN(x) ? "" : x.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
const fmtClock = t => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${(h + 11) % 12 + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const when = e => (e.end_date && e.end_date > e.start_date ? `${fmtDay(e.start_date)} – ${fmtDay(e.end_date)}` : fmtDay(e.start_date));
const whenT = e => `${when(e)} · ${fmtClock(e.start_time?.slice(0, 5))} to ${fmtClock(e.end_time?.slice(0, 5))}`;
const fmtAt = (iso, tz, opts) => { try { return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz }).format(new Date(iso)); } catch (e) { return new Date(iso).toLocaleString("en-US", opts); } };
const closesText = e => fmtAt(e.capture_closes_at, e.timezone, { hour: "numeric", minute: "2-digit", weekday: "short", month: "short", day: "numeric" });
const albumText = e => fmtAt(e.album_closes_at, e.timezone, { month: "short", day: "numeric", year: "numeric" });
const postTime = (p, e) => fmtAt(p.created_at, e.timezone, { hour: "numeric", minute: "2-digit" });
const hhmm = (iso, tz) => fmtAt(iso, tz, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function phase(e) {
  const now = Date.now();
  if (e.status === "closed" || now >= Date.parse(e.album_closes_at)) return "closed";
  if (e.status === "ended" || now >= Date.parse(e.capture_closes_at)) return "album";
  return "live";
}
const guestLink = e => `${location.origin}${location.pathname}#/e/${e.slug}`;
const mediaUrl = path => sb.storage.from("media").getPublicUrl(path).data.publicUrl;
// Videos have a still picture saved next to them (<video>.jpg). Feeds show that and load the video only when played,
// which keeps data use low at big events. Older videos without a picture fall back to loading the start of the video.
const posterUrl = path => mediaUrl(path + ".jpg");
const NOPOSTER = `var v=this.previousElementSibling;v.removeAttribute('poster');v.preload='metadata';this.remove()`;
const videoTag = (p, cls) => `<video class="${cls}" src="${mediaUrl(p.media_path)}" poster="${posterUrl(p.media_path)}" controls playsinline preload="none"></video><img hidden alt="" src="${posterUrl(p.media_path)}" onerror="${NOPOSTER}">`;
const thumbTag = p => p.kind === "video"
  ? `<img class="th" src="${posterUrl(p.media_path)}" alt="" loading="lazy" onerror="this.outerHTML='<video class=&quot;th&quot; src=&quot;${mediaUrl(p.media_path)}#t=0.5&quot; muted playsinline preload=&quot;metadata&quot;></video>'">`
  : `<img class="th" src="${mediaUrl(p.media_path)}" alt="" loading="lazy">`;
const slugify = s => (s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "event") + "-" + Math.random().toString(36).slice(2, 6);

// ───────────── router ─────────────
let cleanup = [];
function onLeave(fn) { cleanup.push(fn); }
async function route() {
  cleanup.forEach(f => { try { f(); } catch (e) {} }); cleanup = []; closeSheet();
  const h = location.hash.replace(/^#\/?/, "");
  const [a, b, c] = h.split("/");
  window.scrollTo(0, 0);
  if (!sb) return setupScreen();
  try {
    if (a === "e" && b) return await guestApp(decodeURIComponent(b));
    if (a === "signin") return signIn();
    if (a === "reset") return resetPassword();
    if (a === "host") {
      if (!isHost()) { ls.set("mme-return", location.hash); location.hash = "#/signin"; return; }
      if (b === "new") return planner(null);
      if (b === "edit" && c) return planner(c);
      if (b === "event" && c) return manage(c);
      return hostHome();
    }
    return home();
  } catch (e) { console.error(e); app.innerHTML = `<div class="view">${BRAND}<div class="banner err">${esc(errMsg(e))}</div><a class="btn2" href="#/">Go back</a></div>`; }
}

function setupScreen() {
  app.innerHTML = `<div class="view">${BRAND}<p class="h2">Almost ready</p><p class="body">This copy of the app isn't connected to its Supabase project yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see SETUP.md).</p></div>`;
}

// ───────────── home & sign in ─────────────
function home() {
  app.innerHTML = `<div class="view">${BRAND}
  <div class="cover"><span class="badge">For hosts</span><h2>Your guests' momentos, in your frame</h2><p>Guests scan a QR code, shoot photos and 10-second videos in a frame you design, and everything collects in one live feed. No app to download.</p></div>
  <a class="act" href="#/host/new"><span class="ico">${svg(I.cam)}</span><span><b>Plan an event</b><span class="s">Design the frame, get your QR code</span></span><span class="chev">›</span></a>
  <a class="act v" href="#/host"><span class="ico">${svg(I.feed)}</span><span><b>My events</b><span class="s">${isHost() ? "See what guests are sharing" : "Sign in to see your events"}</span></span><span class="chev">›</span></a>
  <p class="cap center" style="margin-top:14px">Got a QR code from a host? Just scan it with your camera.</p></div>`;
}

// A note shown on the sign-in screen, e.g. when an emailed link didn't work in this browser.
let authNote = "";
const BASE = () => location.origin + location.pathname;
const goBack = () => { const back = ls.get("mme-return", "#/host"); try { localStorage.removeItem("mme-return"); } catch (e) {} location.hash = back; };
function authErr(e) {
  const m = String(e?.message || e?.error_description || "");
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. If you used to sign in with an emailed link, tap <b>Forgot your password?</b> to set one.";
  if (/already (registered|exists)/i.test(m)) return "There's already an account with this email. Sign in instead.";
  if (/not confirmed/i.test(m)) return "Confirm your email first. Open the link we sent when you made your account.";
  if (/load failed|failed to fetch|networkerror|network request|fetch/i.test(m) || e?.name === "AuthRetryableFetchError") return "We couldn't reach the server. Check your connection and try again.";
  if (/sending.*email|email.*send/i.test(m)) return "We couldn't send the confirmation email just now. Wait a few minutes and try again.";
  if (/rate limit|too many|security purposes/i.test(m)) return "Too many tries in a short time. Wait a few minutes and try again.";
  if (/password/i.test(m) && /(at least|characters|weak|short)/i.test(m)) return "Use a password with at least 8 characters.";
  return esc(m || "Something went wrong. Try again.");
}

function signIn() {
  if (isHost()) { goBack(); return; }
  let mode = ls.get("mme-has-account", false) ? "in" : "up"; // "in" | "up" | "forgot"
  let email = "";
  const note = authNote; authNote = "";
  const draw = (msg = "") => {
    const up = mode === "up", fg = mode === "forgot";
    app.innerHTML = `<div class="view">${BRAND}
    <p class="h2">${fg ? "Reset your password" : up ? "Create your host account" : "Welcome back"}</p>
    <p class="body" style="margin:6px 0 12px">${fg ? "We'll email you a link to choose a new password." : up ? "All your events, frames and guests' momentos stay saved to your account. Guests never need one." : "Sign in to see your events."}</p>
    ${fg ? "" : `<div class="chips" role="tablist"><button type="button" role="tab" class="${up ? "on" : ""}" aria-selected="${up}" data-m="up">Create account</button><button type="button" role="tab" class="${up ? "" : "on"}" aria-selected="${!up}" data-m="in">Sign in</button></div>`}
    ${note && !msg ? `<div class="banner err">${note}</div>` : ""}
    <form id="f" novalidate>
      <label class="lab2" for="em">Email</label><input class="input" id="em" type="email" autocomplete="${up ? "email" : "username"}" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com" value="${esc(email)}">
      ${fg ? "" : `<label class="lab2" for="pw">Password</label><div class="pwrow"><input class="input" id="pw" type="password" autocomplete="${up ? "new-password" : "current-password"}" placeholder="${up ? "At least 8 characters" : "Your password"}"><button type="button" class="ghost" id="eye" aria-label="Show password">Show</button></div>`}
      <div id="msg">${msg}</div>
      <button class="btn" id="go">${fg ? "Email me a reset link" : up ? "Create my account" : "Sign in"}</button>
    </form>
    ${mode === "in" ? `<button class="link" data-m="forgot" style="display:block;margin:14px auto 0">Forgot your password?</button>` : ""}
    ${fg ? `<button class="link" data-m="in" style="display:block;margin:14px auto 0">‹ Back to sign in</button>` : ""}
    <a class="ghost" href="#/" style="display:inline-block;margin-top:10px">‹ Home</a></div>`;
    const f = document.getElementById("f"), emI = document.getElementById("em"), pwI = document.getElementById("pw");
    emI.oninput = () => { email = emI.value; };
    (email && pwI ? pwI : emI).focus({ preventScroll: true });
    const eye = document.getElementById("eye");
    if (eye) eye.onclick = () => { const show = pwI.type === "password"; pwI.type = show ? "text" : "password"; eye.textContent = show ? "Hide" : "Show"; eye.setAttribute("aria-label", show ? "Hide password" : "Show password"); };
    app.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    f.onsubmit = async ev => {
      ev.preventDefault();
      email = emI.value.trim(); const pw = pwI ? pwI.value : "", btn = document.getElementById("go"), out = document.getElementById("msg");
      const show = (h, ok) => { out.innerHTML = `<div class="banner${ok ? "" : " err"}" style="margin:0 0 12px">${h}</div>`; };
      if (!/^\S+@\S+\.\S+$/.test(email)) return show("Enter your email address.");
      if (!fg && mode === "up" && pw.length < 8) return show("Use a password with at least 8 characters.");
      if (!fg && !pw) return show("Enter your password.");
      const label = btn.textContent; btn.disabled = true; btn.textContent = mode === "forgot" ? "Sending…" : mode === "up" ? "Creating your account…" : "Signing in…";
      const done = () => { btn.disabled = false; btn.textContent = label; };
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password: pw });
        if (error) { done(); return show(authErr(error)); }
        ls.set("mme-has-account", true); session = (await sb.auth.getSession()).data.session; goBack();
      } else if (mode === "up") {
        let { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: BASE() } });
        // If the connection dropped (often while Supabase sends a confirmation email), the account may exist anyway.
        if (error && (error.name === "AuthRetryableFetchError" || /load failed|failed to fetch|network/i.test(error.message || ""))) {
          await new Promise(r => setTimeout(r, 1500));
          const tryIn = await sb.auth.signInWithPassword({ email, password: pw });
          if (!tryIn.error) { ls.set("mme-has-account", true); session = tryIn.data.session; toast("Your account is ready"); return goBack(); }
          if (/not confirmed/i.test(tryIn.error.message || "")) { done(); ls.set("mme-has-account", true); return show(`<b>Your account is made.</b> Check your email for a link to confirm it (in Gmail, tap the <b>•••</b> if you don't see the link). Then come back and sign in.`, true); }
        }
        if (error) { done(); if (/already/i.test(error.message)) { mode = "in"; return draw(`<div class="banner err" style="margin:0 0 12px">${authErr(error)}</div>`); } return show(authErr(error)); }
        ls.set("mme-has-account", true);
        if (data.session) { session = data.session; toast("Your account is ready"); return goBack(); }
        done();
        // With email confirmation on, Supabase answers an existing email with an empty user instead of an error.
        if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) { mode = "in"; return draw(`<div class="banner err" style="margin:0 0 12px">There's already an account with this email. Sign in instead.</div>`); }
        show(`<b>Check your email.</b> Tap the link we sent to ${esc(email)} to confirm your account. Open it on this phone, in this browser.`, true);
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: BASE() + "?reset=1" });
        done();
        if (error) return show(authErr(error));
        show(`<b>Check your email.</b> Tap the link we sent to ${esc(email)} to choose a new password. Open it on this phone, in this browser.`, true);
      }
    };
  };
  draw();
}

function resetPassword() {
  if (!isHost()) { authNote = "That reset link didn't work here. It may have expired, or opened in a different browser. Ask for a new one below."; location.hash = "#/signin"; return; }
  app.innerHTML = `<div class="view">${BRAND}<p class="h2">Choose a new password</p><p class="body" style="margin:6px 0 14px">For ${esc(session.user.email || "your account")}.</p>
  <form id="f" novalidate><input type="email" autocomplete="username" value="${esc(session.user.email || "")}" hidden>
  <label class="lab2" for="pw">New password</label><div class="pwrow"><input class="input" id="pw" type="password" autocomplete="new-password" placeholder="At least 8 characters"><button type="button" class="ghost" id="eye" aria-label="Show password">Show</button></div>
  <div id="msg"></div><button class="btn" id="go">Save my new password</button></form></div>`;
  const pwI = document.getElementById("pw"), eye = document.getElementById("eye");
  pwI.focus({ preventScroll: true });
  eye.onclick = () => { const s = pwI.type === "password"; pwI.type = s ? "text" : "password"; eye.textContent = s ? "Hide" : "Show"; };
  document.getElementById("f").onsubmit = async ev => {
    ev.preventDefault(); const btn = document.getElementById("go"), out = document.getElementById("msg");
    if (pwI.value.length < 8) { out.innerHTML = `<div class="banner err" style="margin:0 0 12px">Use a password with at least 8 characters.</div>`; return; }
    btn.disabled = true; btn.textContent = "Saving…";
    const { error } = await sb.auth.updateUser({ password: pwI.value });
    if (error) { btn.disabled = false; btn.textContent = "Save my new password"; out.innerHTML = `<div class="banner err" style="margin:0 0 12px">${authErr(error)}</div>`; return; }
    ls.set("mme-has-account", true); toast("New password saved"); location.hash = "#/host";
  };
}

// ───────────── host: my events ─────────────
async function hostHome() {
  app.innerHTML = `<div class="view"><p class="center"><span class="spin"></span></p></div>`;
  const { data, error } = await sb.from("events").select("*").eq("host_id", uid()).order("created_at", { ascending: false });
  if (error) throw error;
  const badge = { live: "Live", album: "Album open", closed: "Closed" };
  app.innerHTML = `<div class="view">${BRAND}<div class="topbar"><p class="h2">My events</p><button class="ghost" id="out">Sign out</button></div>
  <a class="btn" href="#/host/new" style="margin:8px 0 16px">＋ Plan a new event</a>
  ${data.length ? data.map(e => `<a class="card evcard" href="#/host/event/${e.id}"><span class="chip">${badge[phase(e)]}</span><p class="h2" style="font-size:19px;margin-top:4px">${esc(e.name)}</p><p class="cap" style="margin:2px 0 0">${esc(whenT(e))}</p></a>`).join("") : `<div class="card center"><p class="body">No events yet. Plan your first one.</p></div>`}
  <p class="cap center">Signed in as ${esc(session.user.email || "")}</p></div>`;
  document.getElementById("out").onclick = async () => { await sb.auth.signOut(); location.hash = "#/"; };
}

// ───────────── host: planner ─────────────
const STEPS = ["Details", "Frame", "Schedule", "Review"];
async function planner(id) {
  let ev, step = 0, tryImg = null;
  const draftKey = "mme-draft-" + (id || "new");
  if (id) {
    const { data, error } = await sb.from("events").select("*").eq("id", id).single();
    if (error) throw error;
    ev = { ...data, start_time: data.start_time.slice(0, 5), end_time: data.end_time.slice(0, 5), end_date: data.end_date || "", frame: { ...defaultFrame(), ...data.frame } };
  } else {
    const today = new Date(); today.setDate(today.getDate() + 7);
    ev = ls.get(draftKey, null) || { name: "", host_name: "", start_date: today.toISOString().slice(0, 10), end_date: "", start_time: "19:00", end_time: "23:00", frame: defaultFrame(), schedule: [{ time: "19:00", label: "Doors open" }] };
  }
  const save = () => { if (!id) ls.set(draftKey, ev); };
  const capUntil = () => `9:00 AM ${fmtDay(addDays(lastDay(ev), 1))}`;
  const albumUntil = () => fmtDate(addDays(lastDay(ev), 31));

  function view() {
    const top = `<div class="topbar">${step > 0 ? `<button class="ghost" data-a="back">‹ Back</button>` : `<a class="ghost" href="${id ? `#/host/event/${id}` : "#/host"}" style="line-height:40px;text-decoration:none">‹ ${id ? "Cancel" : "My events"}</a>`}<span class="cap">Step ${step + 1} of 4 · ${STEPS[step]}</span></div><div class="steps">${STEPS.map((_, k) => `<i class="${k <= step ? "on" : ""}"></i>`).join("")}</div>`;
    let b = "";
    const s0 = () => `<p class="h2">${id ? "Details" : "Plan your event"}</p><p class="body" style="margin:4px 0 12px">Guests see this when they scan your QR code.</p>
      <label class="lab2" for="p-name">Event name</label><input class="input" id="p-name" data-f="name" value="${esc(ev.name)}" maxlength="80" placeholder="Maya & Leo's Engagement">
      <label class="lab2" for="p-host">Hosted by</label><input class="input" id="p-host" data-f="host_name" value="${esc(ev.host_name)}" maxlength="60" placeholder="Maya & Leo">
      <div class="two"><div><label class="lab2" for="p-d">Start date</label><input class="input" type="date" id="p-d" data-f="start_date" value="${ev.start_date}"></div><div><label class="lab2" for="p-e">End date (optional)</label><input class="input" type="date" id="p-e" data-f="end_date" value="${ev.end_date}" min="${ev.start_date}"></div></div>
      <div class="two"><div><label class="lab2" for="p-st">Start time</label><input class="input" type="time" id="p-st" data-f="start_time" value="${ev.start_time}"></div><div><label class="lab2" for="p-et">End time</label><input class="input" type="time" id="p-et" data-f="end_time" value="${ev.end_time}"></div></div>
      <div class="note" id="p-note">Guests can capture until <b>${esc(capUntil())}</b>. Then the frame retires and the feed becomes an album until ${esc(albumUntil())}.</div>
      ${id ? "" : `<button class="btn" data-a="next">Next: design the frame</button>`}`;
    const s1 = () => {
      const f = ev.frame, cu = f.style === "custom", anyText = f.title == null || f.title || f.line2 || f.dateText == null || f.dateText;
      const row = (k, label, ph, val) => `<div class="srow wrow"><label class="lab2" for="w-${k}" style="margin:0">${label}</label><input class="input" id="w-${k}" data-w="${k}" placeholder="${ph}" value="${esc(val)}" maxlength="48"><button data-clr="${k}" aria-label="Remove ${label}">×</button></div>`;
      return `<p class="h2">${id ? "Frame" : "Design your frame"}</p><p class="body" style="margin:4px 0 12px">Every guest's photos and videos get this frame.</p>
      <div style="margin:0 8px 12px"><canvas class="framepic" id="pv" width="540" height="672" aria-label="Frame preview"></canvas></div>
      <label class="btn2 pick" style="margin:0 0 12px">${tryImg ? "Try a different photo" : "Try it on my own photo"}<input type="file" accept="image/*" data-up="try"></label>
      ${cu ? `<span class="lab2">Color</span><div class="sw2">${SWATCH.map(([bg], k) => `<button class="${f.bg === k && !f.img ? "on" : ""}" style="background:${bg}" data-sw="${k}" aria-label="Color ${k + 1}"></button>`).join("")}</div>
      <span class="lab2">Pattern</span><div class="chips">${Object.entries(PATTERNS).map(([k, l]) => `<button class="${f.pattern === k && !f.img ? "on" : ""}" data-pat="${k}">${l}</button>`).join("")}</div>
      <span class="lab2" style="margin-bottom:6px">Wording on the frame</span>
      ${row("title", "Title", "Event name", f.title == null ? ev.name : f.title)}${row("line2", "Extra line", "Like: Austin, Texas", f.line2 || "")}${row("dateText", "Date", "Like: December 12, 2026", f.dateText == null ? fmtDate(ev.start_date) : f.dateText)}
      <p class="cap" style="margin:2px 0 12px">Edit any line, or tap × to leave it off. Clear them all if your frame already has your own lettering.</p>
      ${anyText ? `<span class="lab2">Lettering</span><div class="chips">${Object.entries(FONTS).map(([k, [l, css]]) => `<button class="${f.font === k ? "on" : ""}" data-font="${k}" style="font:${fontAt(css, 1).replace(/\d+px/, "17px")}">${l}</button>`).join("")}</div>
      <span class="lab2">Text color</span><div class="sw2"><button class="${!f.ink ? "on" : ""}" data-ink="" style="background:conic-gradient(#7A2E55 0 25%,#7A5A12 0 50%,#4C5C38 0 75%,#1F5F70 0)" aria-label="Match the frame"></button>${INKS.map(k => `<button class="${f.ink === k ? "on" : ""}" style="background:${k}" data-ink="${k}" aria-label="Text color ${k}"></button>`).join("")}</div>` : ""}
      <div class="card" style="margin-top:4px"><p style="font-weight:700;margin:0 0 4px">Or decorate it yourself</p><p class="body" style="margin:0 0 6px">1. Get the blank frame template. 2. Decorate it in any app: Canva, Procreate, or markup in Photos. 3. Upload it here to see it on a real momento.</p>
      <button class="btn2" data-a="tpl">Get the blank template</button>
      <label class="btn2 pick">${f.img ? "Upload a different frame" : "Upload my decorated frame"}<input type="file" accept="image/png,image/jpeg,image/webp" data-up="frame"></label>${f.img ? `<button class="ghost" style="width:100%;margin-top:4px" data-a="noimg">Remove my frame</button>` : ""}</div>` : ""}
      <span class="lab2" style="margin-top:12px">${cu ? "Or start from a ready-made frame" : "Frame"}</span><div class="chips">${Object.entries(READY).map(([k, l]) => `<button class="${f.style === k ? "on" : ""}" data-style="${k}">${l}</button>`).join("")}</div>
      ${id ? "" : `<button class="btn" data-a="next" style="margin-top:6px">Next: the schedule</button>`}`;
    };
    const s2 = () => `<p class="h2">The schedule</p><p class="body" style="margin:4px 0 12px">These moments show on the timeline, with guests' momentos placed around them. Optional.</p>
      ${ev.schedule.map((s, k) => `<div class="srow"><input class="input" type="time" data-st="${k}" value="${s.time}" aria-label="Time"><input class="input" data-sl="${k}" value="${esc(s.label)}" placeholder="What happens" aria-label="What happens" maxlength="60"><button data-srm="${k}" aria-label="Remove">×</button></div>`).join("")}
      <button class="btn2" data-a="sadd" style="margin:4px 0 14px">＋ Add a moment</button>${id ? "" : `<button class="btn" data-a="next">Next: review</button>`}`;
    const s3 = () => `<p class="h2">Review</p><div style="margin:10px 0 14px">${[["Event", ev.name], ["Hosted by", ev.host_name], ["When", whenT(ev)], ["Capture closes", capUntil()], ["Album open until", albumUntil()], ["Frame", READY[ev.frame.style]], ["Schedule", `${ev.schedule.filter(s => s.time && s.label.trim()).length} moments`]].map(([k, v]) => `<div class="sumr"><span>${k}</span><b>${esc(v)}</b></div>`).join("")}</div>
      <p class="cap" style="margin:0 0 12px">Free while we're in early access. Guests never pay.</p>
      <div id="perr"></div><button class="btn" data-a="create">${id ? "Save changes" : "Create my event"}</button>`;
    if (id) {
      const head = `<div class="topbar"><a class="ghost" href="#/host/event/${id}" style="line-height:40px;text-decoration:none">‹ Cancel</a><button class="ghost" data-a="create" style="color:var(--orange);font-weight:700">Save</button></div><p class="h1">Edit event</p><p class="body" style="margin:0 0 16px">Change anything below, then save. Guests see the changes right away.</p>`;
      const sec = h => `<div class="card" style="padding:16px 14px">${h}</div>`;
      b = head + sec(s0()) + sec(s1()) + sec(s2()) + `<div id="perr"></div><button class="btn" data-a="create">Save changes</button>`;
    } else b = [s0, s1, s2, s3][step]();
    app.innerHTML = `<div class="view">${id ? "" : top}${b}</div>`;
    if (id || step === 1) drawPreview();
  }
  let pvN = 0;
  async function drawPreview() { const n = ++pvN, c = document.getElementById("pv"); if (!c) return; const tmp = document.createElement("canvas"); await preview(tmp, ev.frame, ev, tryImg); if (n === pvN && document.getElementById("pv")) c.getContext("2d").drawImage(tmp, 0, 0); }
  const rerender = () => { const y = scrollY; view(); scrollTo(0, y); };

  app.oninput = e => {
    const t = e.target;
    if (t.dataset.f) { ev[t.dataset.f] = t.value; save(); const n = document.getElementById("p-note"); if (n) n.innerHTML = `Guests can capture until <b>${esc(capUntil())}</b>. Then the frame retires and the feed becomes an album until ${esc(albumUntil())}.`; }
    if (t.dataset.w) { ev.frame[t.dataset.w] = t.value; save(); drawPreview(); }
    if (t.dataset.st !== undefined) { ev.schedule[+t.dataset.st].time = t.value; save(); }
    if (t.dataset.sl !== undefined) { ev.schedule[+t.dataset.sl].label = t.value; save(); }
  };
  app.onchange = async e => {
    const t = e.target, f = t.files && t.files[0]; if (!t.dataset.up || !f) return;
    if (t.dataset.up === "try") { tryImg = URL.createObjectURL(f); rerender(); }
    if (t.dataset.up === "frame") {
      if (f.size > 10 * 1024 * 1024) return toast("That file is over 10 MB. Save it smaller and try again.");
      toast("Uploading your frame…");
      const path = `${uid()}/${crypto.randomUUID()}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`;
      const { error } = await sb.storage.from("frames").upload(path, f, { contentType: f.type });
      if (error) return toast(errMsg(error));
      ev.frame.img = sb.storage.from("frames").getPublicUrl(path).data.publicUrl; save(); rerender(); toast("Frame uploaded");
    }
  };
  app.onclick = async e => {
    const t = e.target.closest("button"); if (!t) return; const D = t.dataset;
    if (D.sw) { ev.frame.bg = +D.sw; ev.frame.img = null; }
    else if (D.pat) { ev.frame.pattern = D.pat; ev.frame.img = null; }
    else if (D.font) ev.frame.font = D.font;
    else if (D.ink !== undefined) ev.frame.ink = D.ink;
    else if (D.clr) ev.frame[D.clr] = "";
    else if (D.style) ev.frame.style = D.style;
    else if (D.srm !== undefined) ev.schedule.splice(+D.srm, 1);
    else if (D.a === "sadd") ev.schedule.push({ time: ev.end_time || "21:00", label: "" });
    else if (D.a === "noimg") ev.frame.img = null;
    else if (D.a === "back") step--;
    else if (D.a === "tpl") {
      const url = makeTemplate().toDataURL("image/png");
      sheet(`<p class="h2" style="font-size:20px">Your blank frame</p><p class="body" style="margin:6px 0 10px">Save it, decorate the edges any way you like, then upload it. Keep the grey window clear (the momento goes there) and the bottom strip clear for your wording, or put your own lettering there and clear the wording lines.</p><img src="${url}" alt="Blank frame template" style="width:100%;border-radius:6px;margin:4px 0 10px"><a class="btn" href="${url}" download="momo-frame-template.png">Download the template</a><p class="cap" style="margin:8px 0 0">1080 × 1344 pixels. Save your design at the same size. On iPhone you can also press and hold the picture and choose Save to Photos.</p><button class="btn2" data-close>Done</button>`);
      return;
    }
    else if (D.a === "next") {
      if (step === 0) {
        if (!ev.name.trim() || !ev.host_name.trim()) return toast("Add the event name and who's hosting");
        if (!ev.start_date) return toast("Pick a date");
        if (ev.end_date && ev.end_date < ev.start_date) ev.end_date = "";
      }
      step++;
    }
    else if (D.a === "create") return create(t);
    else return;
    save(); rerender(); if (D.a === "next" || D.a === "back") scrollTo(0, 0);
  };
  async function create(btn) {
    if (!ev.name.trim() || !ev.host_name.trim()) { toast("Add the event name and who's hosting"); return; }
    btn.disabled = true; btn.textContent = id ? "Saving…" : "Creating…";
    const last = lastDay(ev);
    const row = {
      name: ev.name.trim(), host_name: ev.host_name.trim(), start_date: ev.start_date, end_date: ev.end_date || null,
      start_time: ev.start_time, end_time: ev.end_time, frame: ev.frame,
      schedule: ev.schedule.filter(s => s.time && s.label.trim()).map(s => ({ time: s.time, label: s.label.trim() })).sort((a, b) => a.time.localeCompare(b.time)),
      capture_closes_at: new Date(addDays(last, 1) + "T09:00").toISOString(),
      album_closes_at: new Date(addDays(last, 31) + "T23:59").toISOString(),
    };
    let res;
    if (id) res = await sb.from("events").update(row).eq("id", id).select().single();
    else res = await sb.from("events").insert({ ...row, slug: slugify(ev.name), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago" }).select().single();
    if (res.error) { btn.disabled = false; btn.textContent = id ? "Save changes" : "Create my event"; document.getElementById("perr").innerHTML = `<div class="banner err">${esc(errMsg(res.error))}</div>`; return; }
    try { localStorage.removeItem(draftKey); } catch (e) {}
    location.hash = `#/host/event/${res.data.id}${id ? "" : "/new"}`;
  }
  onLeave(() => { app.oninput = app.onchange = app.onclick = null; });
  view();
}

// ───────────── host: manage an event ─────────────
async function manage(id) {
  const isNew = location.hash.endsWith("/new");
  app.innerHTML = `<div class="view"><p class="center"><span class="spin"></span></p></div>`;
  let { data: ev, error } = await sb.from("events").select("*").eq("id", id).single();
  if (error) throw error;
  let posts = [], reports = new Set(), cmCount = {};
  const qr = await QRCode.toDataURL(guestLink(ev), { width: 600, margin: 1, color: { dark: "#303127", light: "#ffffff" } });
  async function load() {
    const [p, r, c] = await Promise.all([sb.from("posts").select("*").eq("event_id", id).order("created_at", { ascending: false }), sb.from("reports").select("post_id"), sb.from("comments").select("post_id").eq("event_id", id)]);
    posts = p.data || []; reports = new Set((r.data || []).map(x => x.post_id));
    cmCount = {}; (c.data || []).forEach(x => cmCount[x.post_id] = (cmCount[x.post_id] || 0) + 1); view();
  }
  function view() {
    const ph = phase(ev), sent = posts.filter(p => p.to_host).length, feedCount = posts.filter(p => p.in_feed && !p.hidden).length, rep = posts.filter(p => reports.has(p.id) && !p.hidden).length;
    app.innerHTML = `<div class="view"><div class="topbar"><a class="ghost" href="#/host" style="line-height:40px;text-decoration:none">‹ My events</a></div>
    <div class="cover"><span class="badge">${{ live: "Live now", album: "Album open", closed: "Closed" }[ph]}</span><h2>${esc(ev.name)}</h2><p>${esc(whenT(ev))}</p></div>
    ${isNew ? `<p class="h2 center">You're all set!</p><p class="body center" style="margin:4px 0 6px">Print this or show it on a screen at the door.</p>` : `<p class="lab2 center">QR code for the door</p>`}
    <img class="qr" src="${qr}" alt="QR code that opens the event">
    <p class="cap center" style="overflow-wrap:anywhere;margin:0 0 10px">${esc(guestLink(ev))}</p>
    <div class="two" style="align-items:stretch"><button class="btn" data-a="copy">Copy invite link</button><a class="btn2" style="margin:0" href="${qr}" download="${esc(ev.slug)}-qr.png">Download QR</a></div>
    <div class="stats" style="margin-top:14px"><div><b>${posts.length}</b><span>MOMENTOS</span></div><hr><div><b style="color:#8B63C9">${sent}</b><span>SENT TO YOU</span></div><hr><div><b style="color:#3A9AB3">${reports.size ? rep : feedCount}</b><span>${reports.size ? "REPORTED" : "IN THE FEED"}</span></div></div>
    <div class="card" style="padding:10px 14px"><div class="sumr" style="border:0;padding:4px 0"><span>${ph === "live" ? "Capture closes" : "Album open until"}</span><b>${esc(ph === "live" ? closesText(ev) : albumText(ev))}</b></div></div>
    ${ph === "live" ? `<button class="btn" data-a="end">End the event now</button><p class="cap" style="margin:6px 2px 12px">Retires the frame and turns the feed into an album. Happens on its own at ${esc(closesText(ev))}.</p>` : ""}
    ${posts.length && ph !== "closed" ? `<button class="${ph === "live" ? "btn2" : "btn"}" data-a="dlall">Download everything</button>` : ""}
    ${ph === "album" ? `<button class="ghost" style="width:100%;margin-top:6px" data-a="close">Close the album now</button>` : ""}
    ${ph === "closed" ? `<div class="card center"><p class="body">The album is closed. Guests can't see it anymore.</p></div>${posts.length ? `<button class="btn2" data-a="dlall">Download everything</button>` : ""}` : ""}
    <a class="btn2" href="#/e/${esc(ev.slug)}">See it as a guest</a><a class="btn2" href="#/host/edit/${ev.id}">Edit the event</a>
    <p class="h2" style="font-size:19px;margin:22px 0 4px">What guests sent</p><p class="cap" style="margin:0 0 10px">${posts.length ? `${posts.length} momentos · ${sent} sent to you${rep ? ` · ${rep} reported` : ""}` : "Nothing yet. New momentos appear here as guests post them."}</p>
    ${posts.map(p => `<div class="irow${p.hidden ? " hid" : ""}">${thumbTag(p)}<div><b style="font-size:14px">${esc(p.guest_name)}</b> <span class="cap">${esc(postTime(p, ev))} · ${p.kind}</span>${p.caption ? `<div class="cap" style="color:var(--ink2)">${esc(p.caption)}</div>` : ""}<div>${p.to_host ? '<span class="chip">Sent to you</span>' : ""}${!p.in_feed ? '<span class="chip">Not in feed</span>' : ""}${p.hidden ? '<span class="chip">Hidden</span>' : ""}${reports.has(p.id) ? '<span class="chip r">Reported</span>' : ""}${cmCount[p.id] ? `<span class="chip">${cmCount[p.id]} comment${cmCount[p.id] > 1 ? "s" : ""}</span>` : ""}</div></div><div style="display:grid;gap:4px"><a class="lbtn" style="display:grid;place-items:center;text-decoration:none;font-size:13px" href="${mediaUrl(p.media_path)}" target="_blank" rel="noopener">Open</a>${p.in_feed ? `<button class="lbtn" data-hide="${p.id}" style="font-size:13px">${p.hidden ? "Show" : "Hide"}</button>` : ""}</div></div>`).join("")}
    <p class="cap" style="margin-top:8px">Hide removes a momento from the feed for every guest. To read or delete comments, open <b>See it as a guest</b>: as the host you can delete any comment there.</p>
    <button class="ghost danger" data-a="delete" style="width:100%;margin-top:22px">${svg(I.trash)} Delete this event</button>
    <p class="cap center" style="margin:2px 0 0">Removes the event, its frame and every momento for good.</p></div>`;
  }
  app.onclick = async e => {
    const t = e.target.closest("button"); if (!t) return; const D = t.dataset;
    if (D.hide) { const p = posts.find(x => x.id === D.hide); const { error } = await sb.from("posts").update({ hidden: !p.hidden }).eq("id", p.id); if (error) return toast(errMsg(error)); p.hidden = !p.hidden; view(); return; }
    if (D.a === "copy") { try { await navigator.clipboard.writeText(guestLink(ev)); toast("Invite link copied"); } catch (er) { toast(guestLink(ev)); } }
    if (D.a === "end" || D.a === "close") {
      const s = D.a === "end" ? "ended" : "closed";
      if (!confirmSheet(D.a === "end" ? "End the event now?" : "Close the album now?", D.a === "end" ? "Guests won't be able to take new momentos. The feed becomes an album they can still view and save from." : "Guests won't be able to see the album anymore. You can still download everything here.", D.a === "end" ? "End the event" : "Close the album", async () => {
        const { data, error } = await sb.from("events").update({ status: s }).eq("id", ev.id).select().single();
        if (error) return toast(errMsg(error)); ev = data; view(); toast(s === "ended" ? "Event ended. The feed is now an album" : "Album closed");
      })) return;
    }
    if (D.a === "dlall") downloadAll(t);
    if (D.a === "delete") deleteSheet();
  };
  function deleteSheet() {
    const n = posts.length;
    const d = sheet(`<p class="h2" style="font-size:20px">Delete ${esc(ev.name)}?</p>
      <p class="body" style="margin:8px 0 10px">This deletes the event, its frame${n ? `, and all ${n} momento${n > 1 ? "s" : ""} guests took, with their comments` : ""}. The QR code and invite link stop working. <b>This can't be undone.</b></p>
      ${n ? `<p class="body" style="margin:0 0 10px">Want to keep the momentos? Tap <b>Download everything</b> first.</p>` : ""}
      <label class="lab2" for="delname">Type <b>DELETE</b> to confirm</label><input class="input" id="delname" autocomplete="off" autocapitalize="characters" spellcheck="false">
      <button class="btn danger" id="yes" disabled>Delete forever</button><button class="btn2" data-close>Cancel</button>`);
    const inp = d.querySelector("#delname"), yes = d.querySelector("#yes");
    inp.oninput = () => { yes.disabled = inp.value.trim().toUpperCase() !== "DELETE"; };
    yes.onclick = async () => { yes.disabled = true; yes.textContent = "Deleting…"; try { await deleteEvent(); } catch (er) { yes.disabled = false; yes.textContent = "Delete forever"; toast(errMsg(er)); } };
  }
  async function deleteEvent() {
    // 1. the files, while the event still exists (the storage rules check you host it)
    const { data: paths, error: pe } = await sb.rpc("event_media_paths", { p_event: ev.id });
    if (pe) throw pe;
    const files = (paths || []).map(x => typeof x === "string" ? x : x.event_media_paths);
    for (let i = 0; i < files.length; i += 500) { const { error } = await sb.storage.from("media").remove(files.slice(i, i + 500)); if (error) throw error; }
    // 2. the uploaded frame, unless another of your events uses the same picture
    const img = ev.frame && ev.frame.img, mark = "/object/public/frames/";
    if (img && img.includes(mark)) {
      const { count } = await sb.from("events").select("id", { count: "exact", head: true }).eq("host_id", uid()).neq("id", ev.id).eq("frame->>img", img);
      if (!count) await sb.storage.from("frames").remove([decodeURIComponent(img.split(mark)[1].split("?")[0])]);
    }
    // 3. the event (its posts, likes, reports and comments go with it)
    const { error } = await sb.from("events").delete().eq("id", ev.id);
    if (error) throw error;
    closeSheet(); toast("Event deleted"); location.hash = "#/host";
  }
  function confirmSheet(title, text, yes, fn) {
    const d = sheet(`<p class="h2" style="font-size:20px">${esc(title)}</p><p class="body" style="margin:8px 0 14px">${esc(text)}</p><button class="btn" id="yes">${esc(yes)}</button><button class="btn2" data-close>Cancel</button>`);
    d.querySelector("#yes").onclick = () => { closeSheet(); fn(); };
    return true;
  }
  async function downloadAll(btn) {
    const JSZip = (await import("jszip")).default, zip = new JSZip();
    btn.disabled = true; let n = 0;
    for (const p of posts) {
      btn.textContent = `Packing ${++n} of ${posts.length}…`;
      try { const r = await fetch(mediaUrl(p.media_path)); const b = await r.blob(); zip.file(`${String(n).padStart(3, "0")}-${p.guest_name.replace(/[^\w-]+/g, "_")}-${hhmm(p.created_at, ev.timezone).replace(":", "")}.${p.media_path.split(".").pop()}`, b); } catch (er) {}
    }
    btn.textContent = "Making the zip…";
    const out = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(out); a.download = `${ev.slug}-momentos.zip`; a.click();
    btn.disabled = false; btn.textContent = "Download everything";
  }
  const ch = sb.channel("host-" + id).on("postgres_changes", { event: "*", schema: "public", table: "posts", filter: `event_id=eq.${id}` }, () => load()).on("postgres_changes", { event: "*", schema: "public", table: "comments", filter: `event_id=eq.${id}` }, () => load()).subscribe();
  onLeave(() => { sb.removeChannel(ch); app.onclick = null; });
  await load();
}

// ───────────── guest app ─────────────
async function guestApp(slug) {
  app.innerHTML = `<div class="view"><p class="center"><span class="spin"></span></p></div>`;
  const { data: ev, error } = await sb.from("events").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!ev) { app.innerHTML = `<div class="view">${BRAND}<p class="h2">We couldn't find that event</p><p class="body">Check the link or scan the QR code again.</p></div>`; return; }
  ev.frame = { ...defaultFrame(), ...ev.frame };
  const nameKey = "mme-name", joinedKey = "mme-joined-" + ev.id;
  const st = { joined: !!(ls.get(joinedKey, false) && session), tab: "cam", name: ls.get(nameKey, ""), draft: null, posts: [], likes: [], comments: [], cmReports: new Set(), open: new Set(), overlayUrl: null, busy: false };
  st.tab = phase(ev) === "live" ? "cam" : "feed";
  const ph = () => phase(ev);
  const mine = p => p.author_id === uid();
  async function load() {
    if (!session) return;
    const { data: ps } = await sb.from("posts").select("*").eq("event_id", ev.id).order("created_at", { ascending: false });
    st.posts = ps || [];
    const ids = st.posts.map(p => p.id);
    st.likes = ids.length ? (await sb.from("likes").select("post_id,user_id").in("post_id", ids)).data || [] : [];
    st.comments = (await sb.from("comments").select("*").eq("event_id", ev.id).order("created_at", { ascending: true })).data || [];
    const cids = st.comments.map(c => c.id);
    st.cmReports = new Set(cids.length ? ((await sb.from("comment_reports").select("comment_id").in("comment_id", cids)).data || []).map(r => r.comment_id) : []);
  }
  const amHost = () => ev.host_id === uid();
  const cmFor = id => st.comments.filter(c => c.post_id === id);
  function commentsBlock(x) {
    const list = cmFor(x.id), canWrite = ph() !== "closed";
    return `<div class="cmts">${list.map(c => `<div class="cm"><p><b>${esc(c.guest_name)}</b> ${esc(c.body)}</p><div class="cmmeta"><span>${esc(postTime(c, ev))}</span>${amHost() && st.cmReports.has(c.id) ? '<span class="chip r">Reported</span>' : ""}${c.author_id === uid() || amHost() ? `<button data-cmdel="${c.id}">Delete</button>` : `<button data-cmrep="${c.id}">${st.cmReports.has(c.id) ? "Reported" : "Report"}</button>`}</div></div>`).join("") || `<p class="cap" style="margin:0 0 6px">No comments yet.</p>`}
    ${canWrite ? `<form class="cmform" data-cmform="${x.id}"><input class="input" data-cmin="${x.id}" maxlength="300" placeholder="Add a comment as ${esc(st.name || "a guest")}" aria-label="Add a comment" autocomplete="off" enterkeyhint="send"><button class="lbtn" type="submit">Send</button></form>` : ""}</div>`;
  }
  const feedPosts = () => st.posts.filter(p => p.in_feed && !p.hidden);
  const likeCount = id => st.likes.filter(l => l.post_id === id).length;
  const iLike = id => st.likes.some(l => l.post_id === id && l.user_id === uid());
  const media = (p, cls = "framepic") => p.kind === "video" ? videoTag(p, cls) : `<img class="${cls}" src="${mediaUrl(p.media_path)}" alt="Momento by ${esc(p.guest_name)}" loading="lazy">`;

  function joinView() {
    const p = ph(), over = p !== "live";
    return `<div class="view">${BRAND}<div class="cover"><span class="badge">${over ? "The event album" : "You're invited to capture"}</span><h2>${esc(ev.name)}</h2><p>${esc(whenT(ev))} · hosted by ${esc(ev.host_name)}</p></div>
    ${p === "closed" ? `<div class="card center"><p class="h2" style="font-size:19px">This album has closed</p><p class="body">Momentos guests saved to their phones are still theirs.</p></div>` : `
    <p class="body" style="margin-bottom:14px">${over ? `The event is over. See everyone's momentos and save your favorites until ${esc(albumText(ev))}.` : `Take photos and 10-second videos in the event frame. Keep them, send them to ${esc(ev.host_name)}, and see everyone's on the event feed.`}</p>
    <div style="max-width:220px;margin:0 auto 16px;transform:rotate(-2deg)"><canvas class="framepic" id="pv" width="540" height="672" aria-label="The event frame"></canvas></div>
    <label class="cap" for="gname">Your first name${over ? "" : ", so people know who posted"}</label><input class="input" id="gname" placeholder="First name" value="${esc(st.name)}" autocomplete="given-name" maxlength="40">
    <button class="btn" data-a="join">${over ? "Open the album" : "Join the event"}</button>
    ${over ? "" : `<p class="cap center" style="margin:12px 0 0">Free for guests. No app to download.</p>`}`}</div>`;
  }
  function camView() {
    const d = st.draft;
    if (ph() !== "live") return `<p class="h2" style="margin:4px 0 8px">Capture</p><div class="card center"><p class="h2" style="font-size:19px">This frame is retired</p><p class="body">Capturing closed ${esc(closesText(ev))}. Every momento already taken keeps the frame.</p></div><button class="btn2" data-tab="feed">See the album</button>`;
    if (!d) return `<p class="h2" style="margin:4px 0 4px">Capture</p><p class="body" style="margin-bottom:12px">Hi ${esc(st.name || "there")}! Everything you take is framed for ${esc(ev.name)}.</p>
      <div style="max-width:250px;margin:0 auto 16px"><canvas class="framepic" id="pv" width="540" height="672" aria-label="The event frame"></canvas></div>
      <label class="act"><span class="ico">${svg(I.cam)}</span><span><b>Capture</b><span class="s">Take a photo or a 10-second video</span></span><span class="chev">›</span><input type="file" accept="image/*,video/*" capture="environment" data-up="draft" aria-label="Take a photo or video"></label>
      <label class="act c"><span class="ico">${svg(I.up)}</span><span><b>Upload</b><span class="s">Add from your camera roll</span></span><span class="chev">›</span><input type="file" accept="image/*,video/*" data-up="draft" aria-label="Choose from my phone"></label>
      <p class="cap center" style="margin-top:10px">Videos keep their first 10 seconds. You can capture until ${esc(closesText(ev))}.</p>`;
    return `<button class="ghost" data-a="retake" ${st.busy ? "disabled" : ""}>‹ Retake</button>
      <div style="margin:4px 6px 14px">${d.kind === "photo" ? `<img class="framepic" src="${d.previewUrl}" alt="Your framed photo">` : `<div class="vwrap"><video id="draftvid" src="${d.rawUrl}" playsinline muted loop autoplay></video>${st.overlayUrl ? `<img src="${st.overlayUrl}" alt="">` : ""}</div><p class="cap center" style="margin:6px 0 0">${d.long ? "Only the first 10 seconds are kept. " : ""}Your video gets the frame when you post or save it.</p>`}</div>
      <div id="prog"></div>
      <input class="input" id="caption" placeholder="Add a caption (optional)" value="${esc(d.caption)}" maxlength="120">
      <div class="tog"><span>Post to the event feed</span><button class="sw ${d.feed ? "on" : ""}" data-t="feed" role="switch" aria-checked="${d.feed}" aria-label="Post to the event feed"><i></i></button></div>
      <div class="tog"><span>Send to ${esc(ev.host_name)}</span><button class="sw ${d.host ? "on" : ""}" data-t="host" role="switch" aria-checked="${d.host}" aria-label="Send to the host"><i></i></button></div>
      ${d.feed ? `<div class="tog"><span>Let other guests save it</span><button class="sw ${d.share ? "on" : ""}" data-t="share" role="switch" aria-checked="${d.share}" aria-label="Let other guests save it"><i></i></button></div>` : ""}
      <button class="btn" data-a="post" style="margin-top:8px" ${st.busy ? "disabled" : ""}>${d.feed ? "Post" : d.host ? "Send to host" : "Keep it to myself"}</button>
      <button class="btn2" data-a="savedraft" ${st.busy ? "disabled" : ""}>Save to my phone</button>`;
  }
  function feedView() {
    const p = ph(), v = feedPosts();
    if (p === "closed") return `<p class="h2" style="margin:4px 0 10px">Event album</p><div class="card center"><p class="h2" style="font-size:19px">This album has closed</p><p class="body">What you saved to your phone is still yours.</p></div>`;
    return `<p class="h2" style="margin:4px 0 2px">${p === "album" ? "Event album" : "Event feed"}</p><p class="cap" style="margin:0 0 12px">For guests at ${esc(ev.name)}.</p>
    ${p === "album" ? `<div class="banner"><b>The event is over.</b> No new posts. Save your favorites before the album closes on ${esc(albumText(ev))}.</div>` : ""}
    ${v.length ? v.map(x => `<div class="post"><div class="phead"><span class="av" style="background:${COLORS[x.guest_name.length % COLORS.length]}">${esc(x.guest_name[0] || "?")}</span><div><b>${esc(x.guest_name)}</b><span>${esc(postTime(x, ev))}</span></div></div>${media(x)}${x.caption ? `<p class="capt">${esc(x.caption)}</p>` : ""}
      <div class="pact"><button data-cm="${x.id}" aria-expanded="${st.open.has(x.id)}" aria-label="Comments">${svg(I.chat)}${cmFor(x.id).length}</button><button data-like="${x.id}" class="${iLike(x.id) ? "liked" : ""}" aria-pressed="${iLike(x.id)}" aria-label="Like">${svg(iLike(x.id) ? I.heart.replace("<path", '<path fill="currentColor"') : I.heart)}${likeCount(x.id)}</button>${x.guests_can_save || mine(x) ? `<button data-dl="${x.id}" style="margin-left:auto">${svg(I.dl)}Save</button>` : `<span class="cap" style="margin-left:auto">Only ${esc(x.guest_name)} can save this</span>`}${mine(x) ? "" : `<button data-report="${x.id}" aria-label="Report">${svg(I.flag)}</button>`}</div>${st.open.has(x.id) ? commentsBlock(x) : (() => { const l = cmFor(x.id); return l.length ? `<button class="cmpeek" data-cm="${x.id}"><b>${esc(l[l.length - 1].guest_name)}</b> ${esc(l[l.length - 1].body)}${l.length > 1 ? ` <span>· View all ${l.length}</span>` : ""}</button>` : ""; })()}</div>`).join("") : `<div class="card center"><p class="h2" style="font-size:18px">No posts yet</p><p class="body">${p === "live" ? "Be the first to capture the event." : "Nothing was posted to the feed."}</p></div>`}`;
  }
  function mineView() {
    const m = st.posts.filter(mine);
    return `<p class="h2" style="margin:4px 0 2px">My momentos</p><p class="cap" style="margin:0 0 12px">Everything you took at ${esc(ev.name)}, including the ones you kept to yourself.</p>
    ${ph() !== "closed" ? `<div class="banner"><b>Here until ${esc(albumText(ev))}.</b> Save the ones you love to your phone to keep them.</div>` : ""}
    ${m.length ? m.map(x => `<div class="post">${media(x)}${x.caption ? `<p class="capt">${esc(x.caption)}</p>` : ""}<div class="pact"><span class="cap">${esc(postTime(x, ev))} · ${!x.in_feed ? (x.to_host ? "Sent to the host" : "Just for you") : x.hidden ? "Hidden by the host" : x.guests_can_save ? "In the feed · guests can save" : "In the feed · only you can save"}</span><button data-dl="${x.id}" style="margin-left:auto">${svg(I.dl)}Save</button><button data-del="${x.id}" aria-label="Delete">${svg(I.trash)}</button></div>${x.in_feed && !x.hidden ? `<div class="tog" style="padding-top:0"><span style="font-weight:500">Let other guests save it</span><button class="sw ${x.guests_can_save ? "on" : ""}" data-pshare="${x.id}" role="switch" aria-checked="${x.guests_can_save}" aria-label="Let other guests save it"><i></i></button></div>` : ""}</div>`).join("") : `<div class="card center"><p class="h2" style="font-size:18px">Nothing yet</p><p class="body">Momentos you take at the event collect here.</p>${ph() === "live" ? `<button class="btn2" data-tab="cam">Take one now</button>` : ""}</div>`}`;
  }
  function timeView() {
    if (ph() === "closed") return feedView();
    const v = feedPosts().map(p => ({ ...p, t: hhmm(p.created_at, ev.timezone) }));
    const items = [...(ev.schedule || []).map(s => ({ ...s, t: s.time, mark: 1 })), ...v].sort((a, b) => a.t.localeCompare(b.t) || (b.mark || 0) - (a.mark || 0));
    return `<p class="h2" style="margin:4px 0 2px">The event timeline</p><p class="cap" style="margin:0 0 12px">${v.length} momentos, placed by the time they were taken.</p>
    ${items.length ? `<ul class="tl">${items.map(x => x.mark ? `<li class="mark"><span class="t">${fmtClock(x.t)}</span><span class="ev">${esc(x.label)}</span></li>` : `<li><span class="t">${fmtClock(x.t)}</span><div class="row">${thumbTag(x)}<span class="body"><b style="color:var(--ink)">${esc(x.guest_name)}</b> ${x.kind === "video" ? "filmed a video" : "took a photo"}${x.caption ? `: ${esc(x.caption)}` : ""}</span></div></li>`).join("")}</ul>` : `<div class="card center"><p class="body">Nothing on the timeline yet.</p></div>`}`;
  }
  function view() {
    if (!st.joined) { app.innerHTML = joinView(); drawPv(); return; }
    const y = scrollY;
    const body = st.tab === "cam" ? camView() : st.tab === "feed" ? feedView() : st.tab === "mine" ? mineView() : timeView();
    app.innerHTML = `<div class="view tabbed">${body}</div><nav class="tabbar">${[["cam", "Capture"], ["feed", ph() === "live" ? "Feed" : "Album"], ["mine", "Mine"], ["time", "Timeline"]].map(([k, l]) => `<button class="${st.tab === k ? "on" : ""}" data-tab="${k}" aria-current="${st.tab === k}">${svg(I[k])}${l}</button>`).join("")}</nav>`;
    if (st.keepY) scrollTo(0, y); st.keepY = false;
    drawPv();
    // preview only the part that will be kept: the first 10 seconds, on repeat
    const dv = document.getElementById("draftvid");
    if (dv) {
      dv.addEventListener("loadedmetadata", () => { if (st.draft && dv.duration > 10.5 && !st.draft.long) { st.draft.long = true; rerender(); } });
      dv.addEventListener("timeupdate", () => { if (dv.currentTime >= 10) dv.currentTime = 0; });
    }
  }
  function drawPv() { const c = document.getElementById("pv"); if (c) preview(c, ev.frame, ev); }
  const rerender = () => { st.keepY = true; view(); };

  async function join() {
    const nm = (document.getElementById("gname")?.value || "").trim();
    if (!nm) return toast("Add your first name to join");
    st.name = nm; ls.set(nameKey, nm);
    if (!session) { const { error } = await sb.auth.signInAnonymously(); if (error) return toast(error.status === 429 || /rate limit/i.test(error.message || "") ? "Lots of people are joining on this Wi-Fi. Turn off Wi-Fi to use your cell data, then tap Join again." : errMsg(error)); session = (await sb.auth.getSession()).data.session; }
    ls.set(joinedKey, true); st.joined = true;
    await load(); subscribe(); view(); toast(`Welcome, ${nm}!`);
  }
  async function makeFile(d, onProg) {
    if (d.out) return d.out;
    d.out = d.kind === "photo" ? await framePhoto(d.file, ev.frame, ev) : await frameVideo(d.file, ev.frame, ev, onProg);
    return d.out;
  }
  const showProg = f => { const el = document.getElementById("prog"); if (el) el.innerHTML = `<p class="cap center" style="margin:0">Framing your video…</p><div class="prog"><i style="width:${Math.round(f * 100)}%"></i></div>`; };
  async function post() {
    const d = st.draft; if (!d || st.busy) return;
    if (ph() !== "live") { st.draft = null; view(); return toast("The event just ended, so new posts are closed"); }
    st.busy = true; d.caption = document.getElementById("caption")?.value.trim() || "";
    rerender();
    try {
      const out = await makeFile(d, showProg);
      const el = document.getElementById("prog"); if (el) el.innerHTML = `<p class="cap center"><span class="spin"></span> Uploading…</p>`;
      const path = `${ev.id}/${uid()}/${crypto.randomUUID()}.${out.ext}`;
      const up = await sb.storage.from("media").upload(path, out.blob, { contentType: out.type });
      if (up.error) throw up.error;
      if (out.poster) await sb.storage.from("media").upload(path + ".jpg", out.poster, { contentType: "image/jpeg" }).catch(() => {});
      const { error } = await sb.from("posts").insert({ event_id: ev.id, guest_name: st.name, kind: out.kind, media_path: path, caption: d.caption, in_feed: d.feed, to_host: d.host, guests_can_save: d.feed && d.share });
      if (error) { await sb.storage.from("media").remove([path, path + ".jpg"]); throw error; }
      st.busy = false; st.draft = null; await load();
      st.tab = d.feed ? "feed" : "mine"; view();
      toast(d.feed ? (d.host ? `Posted, and sent to ${ev.host_name}` : "Posted to the feed") : d.host ? `Sent to ${ev.host_name}` : "Kept to yourself");
    } catch (e) { st.busy = false; rerender(); toast(errMsg(e)); }
  }
  async function saveDraft() {
    const d = st.draft; if (!d || st.busy) return;
    st.busy = true; rerender();
    try { const out = await makeFile(d, showProg); st.busy = false; rerender(); await saveToPhone(out.blob, `${ev.slug}-momento.${out.ext}`); }
    catch (e) { st.busy = false; rerender(); toast(errMsg(e)); }
  }
  async function savePost(p) {
    toast("Getting it ready…");
    try { const r = await fetch(mediaUrl(p.media_path)); const b = await r.blob(); await saveToPhone(b, `${ev.slug}-${p.guest_name.replace(/[^\w-]+/g, "_")}.${p.media_path.split(".").pop()}`); }
    catch (e) { toast("Couldn't save that one. Try again."); }
  }
  app.onchange = async e => {
    const t = e.target, f = t.files && t.files[0]; if (t.dataset.up !== "draft" || !f) return;
    const kind = f.type.startsWith("video") ? "video" : f.type.startsWith("image") || /\.(heic|heif|jpe?g|png)$/i.test(f.name) ? "photo" : null;
    if (!kind) return toast("That file isn't a photo or video");
    if (kind === "video" && !canFrameVideo()) return toast("This browser can't frame videos. Try a photo, or open the link in Safari or Chrome.");
    const d = { file: f, kind, caption: "", feed: true, host: true, share: true };
    if (kind === "photo") {
      toast("Framing your photo…");
      try { d.out = await framePhoto(f, ev.frame, ev); d.previewUrl = URL.createObjectURL(d.out.blob); }
      catch (er) { return toast(errMsg(er)); }
    } else {
      d.rawUrl = URL.createObjectURL(f);
      if (!st.overlayUrl) st.overlayUrl = (await makeOverlay(ev.frame, ev)).toDataURL("image/png");
    }
    st.draft = d; view(); scrollTo(0, 0);
  };
  app.oninput = e => { if (e.target.id === "caption" && st.draft) st.draft.caption = e.target.value; };
  app.onsubmit = async e => {
    const f = e.target.closest("[data-cmform]"); if (!f) return; e.preventDefault();
    const inp = f.querySelector("input"), body = inp.value.trim(), postId = f.dataset.cmform;
    if (!body) return;
    inp.disabled = true;
    const { data, error } = await sb.from("comments").insert({ post_id: postId, event_id: ev.id, guest_name: st.name || "Guest", body }).select().single();
    inp.disabled = false;
    if (error) return toast(error.message?.includes("row-level") ? "Comments are closed for this momento" : errMsg(error));
    if (!st.comments.some(c => c.id === data.id)) st.comments.push(data);
    st.pending = false; rerender();
    document.querySelector(`[data-cmin="${postId}"]`)?.focus({ preventScroll: true });
  };
  app.onclick = async e => {
    const t = e.target.closest("button"); if (!t || t.disabled) return; const D = t.dataset;
    if (D.tab) { st.tab = D.tab; view(); scrollTo(0, 0); return; }
    if (D.a === "join") return join();
    if (D.a === "retake") { st.draft = null; return view(); }
    if (D.t) { st.draft.caption = document.getElementById("caption")?.value || ""; st.draft[D.t] = !st.draft[D.t]; return rerender(); }
    if (D.a === "post") return post();
    if (D.a === "savedraft") return saveDraft();
    if (D.cm) { st.open.has(D.cm) ? st.open.delete(D.cm) : st.open.add(D.cm); rerender(); if (st.open.has(D.cm)) document.querySelector(`[data-cmin="${D.cm}"]`)?.focus({ preventScroll: true }); return; }
    if (D.cmdel) {
      const s2 = sheet(`<p class="h2" style="font-size:20px">Delete this comment?</p><p class="body" style="margin:8px 0 14px">This can't be undone.</p><button class="btn" id="yes">Delete</button><button class="btn2" data-close>Cancel</button>`);
      s2.querySelector("#yes").onclick = async () => { closeSheet(); const { error } = await sb.from("comments").delete().eq("id", D.cmdel); if (error) return toast(errMsg(error)); st.comments = st.comments.filter(c => c.id !== D.cmdel); rerender(); toast("Comment deleted"); };
      return;
    }
    if (D.cmrep) {
      if (st.cmReports.has(D.cmrep)) return;
      const { error } = await sb.from("comment_reports").insert({ comment_id: D.cmrep });
      if (error && error.code !== "23505") return toast(errMsg(error));
      st.cmReports.add(D.cmrep); rerender(); toast(`Thanks. ${ev.host_name} will take a look.`); return;
    }
    if (D.like) {
      const liked = iLike(D.like);
      const { error } = liked ? await sb.from("likes").delete().eq("post_id", D.like).eq("user_id", uid()) : await sb.from("likes").insert({ post_id: D.like });
      if (error) return toast(errMsg(error));
      if (liked) st.likes = st.likes.filter(l => !(l.post_id === D.like && l.user_id === uid())); else st.likes.push({ post_id: D.like, user_id: uid() });
      return rerender();
    }
    if (D.dl) return savePost(st.posts.find(p => p.id === D.dl));
    if (D.report) {
      const s = sheet(`<p class="h2" style="font-size:20px">Report this post?</p><p class="body" style="margin:8px 0 14px">${esc(ev.host_name)} will see it flagged and can hide it for everyone.</p><button class="btn" id="yes">Report</button><button class="btn2" data-close>Cancel</button>`);
      s.querySelector("#yes").onclick = async () => { closeSheet(); const { error } = await sb.from("reports").insert({ post_id: D.report }); toast(error && error.code !== "23505" ? errMsg(error) : `Thanks. ${ev.host_name} will take a look.`); };
      return;
    }
    if (D.pshare) { const p = st.posts.find(x => x.id === D.pshare); const { error } = await sb.from("posts").update({ guests_can_save: !p.guests_can_save }).eq("id", p.id); if (error) return toast(errMsg(error)); p.guests_can_save = !p.guests_can_save; return rerender(); }
    if (D.del) {
      const p = st.posts.find(x => x.id === D.del);
      const s = sheet(`<p class="h2" style="font-size:20px">Delete this momento?</p><p class="body" style="margin:8px 0 14px">It's removed from the feed and from ${esc(ev.host_name)}'s collection. This can't be undone.</p><button class="btn" id="yes">Delete</button><button class="btn2" data-close>Cancel</button>`);
      s.querySelector("#yes").onclick = async () => { closeSheet(); const { error } = await sb.from("posts").delete().eq("id", p.id); if (error) return toast(errMsg(error)); await sb.storage.from("media").remove([p.media_path, p.media_path + ".jpg"]); st.posts = st.posts.filter(x => x !== p); rerender(); toast("Deleted"); };
    }
  };
  let ch = null, poll = null, soon = null;
  function subscribe() {
    if (ch) return;
    // With hundreds of phones, refreshing all at the same instant floods the database, so each phone waits 1–5s
    // and folds bursts of new posts into one refresh.
    const later = () => { if (!soon) soon = setTimeout(() => { soon = null; refresh(); }, 1000 + Math.random() * 4000); };
    const refresh = async () => {
      await load();
      if (st.draft || !(st.tab === "feed" || st.tab === "time" || st.tab === "mine")) return;
      const typing = document.activeElement?.dataset?.cmin && document.activeElement.value;
      if (typing) { st.pending = true; return; }
      rerender();
    };
    ch = sb.channel("guest-" + ev.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "posts", filter: `event_id=eq.${ev.id}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "comments", filter: `event_id=eq.${ev.id}` }, later)
      .subscribe(status => {
        // If live updates are full or drop out, check for new posts every 20–30s instead, until they come back.
        if (status === "SUBSCRIBED") { clearInterval(poll); poll = null; }
        else if (!poll && /ERROR|TIMED_OUT|CLOSED/.test(status)) poll = setInterval(later, 20000 + Math.random() * 10000);
      });
  }
  // the phase can change while the page is open (frame retires at its time)
  let lastPh = ph();
  const tick = setInterval(() => { const p = ph(); if (p !== lastPh) { lastPh = p; if (p !== "live") st.draft = null; if (st.tab === "cam" && p !== "live") st.tab = "feed"; view(); } }, 30000);
  onLeave(() => { clearInterval(tick); clearInterval(poll); clearTimeout(soon); ch && sb.removeChannel(ch); app.onclick = app.onchange = app.oninput = app.onsubmit = null; });
  if (st.joined) { await load(); subscribe(); }
  view();
}

// ───────────── start ─────────────
async function start() {
  if (sb) {
    session = (await sb.auth.getSession()).data.session;
    sb.auth.onAuthStateChange((evt, s) => {
      const was = session?.user?.id; session = s;
      if (evt === "PASSWORD_RECOVERY" && s) { location.hash = "#/reset"; return; }
      if (evt === "SIGNED_IN" && s && !s.user.is_anonymous && was !== s.user.id && !location.hash.startsWith("#/signin")) {
        const back = ls.get("mme-return", "#/host"); try { localStorage.removeItem("mme-return"); } catch (e) {}
        if (location.hash !== back) location.hash = back; else route();
      }
    });
    // Coming back from an emailed link (confirm account or reset password)
    const q = new URLSearchParams(location.search), hq = new URLSearchParams(location.hash.replace(/^#\/?/, "").includes("=") ? location.hash.slice(1) : "");
    const linkErr = q.get("error_description") || hq.get("error_description");
    const host = session && !session.user.is_anonymous;
    if (linkErr) {
      authNote = /expired|invalid/i.test(linkErr) ? "That email link has expired or was already used. Sign in with your password, or ask for a new link." : esc(linkErr);
      history.replaceState(null, "", location.pathname + "#/signin");
    } else if (q.get("reset")) {
      if (!host) authNote = "That reset link didn't work here. It may have expired, or opened in a different browser than the one you asked from. Ask for a new one below.";
      history.replaceState(null, "", location.pathname + (host ? "#/reset" : "#/signin"));
    } else if (hadCode) {
      if (host) { ls.set("mme-has-account", true); const back = ls.get("mme-return", "#/host"); try { localStorage.removeItem("mme-return"); } catch (e) {} history.replaceState(null, "", location.pathname + back); }
      else { authNote = "Your email is confirmed. Sign in with your email and password."; ls.set("mme-has-account", true); history.replaceState(null, "", location.pathname + "#/signin"); }
    }
  }
  window.addEventListener("hashchange", route);
  route();
  if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("./sw.js").catch(() => {});
}
start();
