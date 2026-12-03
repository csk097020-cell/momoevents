"""Clicks through Momentary Momentos Events against an in-memory stand-in for Supabase."""
import json, uuid, time, base64, re, sys
from urllib.parse import urlparse, parse_qs, unquote
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright

APP = "http://localhost:4173/"
DB = {"events": [], "posts": [], "likes": [], "reports": [], "comments": [], "comment_reports": []}
FILES = {}
HOST = "11111111-1111-1111-1111-111111111111"
LOG = []
SHOTS = "/home/claude/tests/shots"

def jwt(sub, anon):
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
    return enc({"alg": "HS256", "typ": "JWT"}) + "." + enc({"sub": sub, "is_anonymous": anon, "exp": int(time.time()) + 3600, "role": "authenticated"}) + ".sig"

def session(sub, anon, email=None):
    return {"access_token": jwt(sub, anon), "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600,
            "refresh_token": "r", "user": {"id": sub, "aud": "authenticated", "role": "authenticated", "is_anonymous": anon, "email": email or "", "app_metadata": {}, "user_metadata": {}}}

def who(req):
    a = req.headers.get("authorization", "")
    try:
        p = a.split(" ")[1].split(".")[1]; p += "=" * (-len(p) % 4)
        return json.loads(base64.urlsafe_b64decode(p))["sub"]
    except Exception: return None

def match(row, q):
    for k, vs in q.items():
        if k in ("select", "order", "limit", "offset", "columns", "on_conflict"): continue
        v = vs[0]
        if v.startswith("eq."):
            if str(row.get(k)).lower() != v[3:].lower(): return False
        elif v.startswith("in."):
            if str(row.get(k)) not in [x.strip('"') for x in v[4:-1].split(",")]: return False
    return True

def handle(route):
    req = route.request; u = urlparse(req.url); path = u.path; q = parse_qs(u.query); me = who(req)
    LOG.append(f"{req.method} {path}?{u.query[:80]}")
    hdr = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json"}
    if req.method == "OPTIONS": return route.fulfill(status=200, headers=hdr)
    if path.startswith("/auth/v1/signup"):
        em = (json.loads(req.post_data or "{}") or {}).get("email")
        return route.fulfill(status=200, headers=hdr, body=json.dumps(session(HOST if em else str(uuid.uuid4()), not em, em)))
    if path.startswith("/auth/v1/token") and q.get("grant_type") == ["password"]:
        b = json.loads(req.post_data or "{}")
        if b.get("password") != "goodpass1": return route.fulfill(status=400, headers=hdr, body=json.dumps({"error": "invalid_grant", "error_description": "Invalid login credentials", "msg": "Invalid login credentials", "code": "invalid_credentials"}))
        return route.fulfill(status=200, headers=hdr, body=json.dumps(session(HOST, False, b.get("email"))))
    if path.startswith("/auth/v1/recover"): return route.fulfill(status=200, headers=hdr, body="{}")
    if path.startswith("/auth/v1/otp"): return route.fulfill(status=200, headers=hdr, body="{}")
    if path.startswith("/auth/v1/"): return route.fulfill(status=200, headers=hdr, body="{}")
    m = re.match(r"/storage/v1/object/public/(\w+)/(.+)", path)
    if m:
        f = FILES.get(m.group(1) + "/" + unquote(m.group(2)))
        if not f: return route.fulfill(status=404, headers=hdr, body="{}")
        return route.fulfill(status=200, headers={**hdr, "content-type": f[1]}, body=f[0])
    m = re.match(r"/storage/v1/object/(\w+)/(.+)", path)
    if m and req.method == "POST":
        key = m.group(1) + "/" + unquote(m.group(2))
        if m.group(1) == "media":
            ev = next((e for e in DB["events"] if e["id"] == key.split("/")[1]), None)
            if not ev or key.split("/")[2] != me or ev["status"] != "live": return route.fulfill(status=403, headers=hdr, body=json.dumps({"message": "new row violates row-level security policy"}))
        body, ct = req.post_data_buffer, req.headers.get("content-type", "application/octet-stream")
        if ct.startswith("multipart/"):
            bnd = ct.split("boundary=")[1].encode()
            for part in body.split(b"--" + bnd):
                if b"\r\n\r\n" in part:
                    head, data = part.split(b"\r\n\r\n", 1)
                    if b'name=""' in head or b"filename" in head:
                        m2 = re.search(rb"Content-Type: ([^\r]+)", head); ct = m2.group(1).decode() if m2 else ct; body = data[:-2]
        FILES[key] = (body, ct)
        return route.fulfill(status=200, headers=hdr, body=json.dumps({"Key": key}))
    if path.startswith("/storage/v1/object/") and req.method == "DELETE":
        bucket = path.rstrip("/").split("/")[-1]; gone = []
        for k in (json.loads(req.post_data or "{}") or {}).get("prefixes", []):
            if FILES.pop(bucket + "/" + k, None) is not None: gone.append({"name": k})
        return route.fulfill(status=200, headers=hdr, body=json.dumps(gone))
    if path == "/rest/v1/rpc/event_media_paths":
        e = (json.loads(req.post_data or "{}") or {}).get("p_event")
        mine = any(x["id"] == e and x["host_id"] == me for x in DB["events"])
        return route.fulfill(status=200, headers=hdr, body=json.dumps([k[6:] for k in FILES if mine and k.startswith(f"media/{e}/")]))
    m = re.match(r"/rest/v1/(\w+)", path)
    if m:
        t = DB[m.group(1)]; single = "vnd.pgrst.object" in req.headers.get("accept", "")
        if req.method == "GET":
            rows = [r for r in t if match(r, q)]
            if m.group(1) == "posts":  # mimic RLS
                rows = [r for r in rows if r["author_id"] == me or (any(e["id"] == r["event_id"] and e["host_id"] == me for e in DB["events"]) and (r["to_host"] or r["in_feed"])) or (r["in_feed"] and not r["hidden"])]
            if "order" in q:
                col, *d = q["order"][0].split("."); rows.sort(key=lambda r: r.get(col) or "", reverse="desc" in d)
        elif req.method == "POST":
            body = json.loads(req.post_data); body = body if isinstance(body, list) else [body]; rows = []
            for b in body:
                r = {"id": str(uuid.uuid4()), "created_at": datetime.now(timezone.utc).isoformat(), **b}
                if m.group(1) == "events":
                    if me == HOST: r.update(host_id=me, status="live", paid=True)
                    else: return route.fulfill(status=403, headers=hdr, body=json.dumps({"message": "new row violates row-level security policy"}))
                if m.group(1) == "posts": r = {"in_feed": True, "to_host": True, "guests_can_save": True, "hidden": False, "caption": "", "author_id": me, **r}
                if m.group(1) in ("likes", "reports", "comment_reports"): r["user_id"] = me
                if m.group(1) == "comments": r["author_id"] = me
                t.append(r); rows.append(r)
        elif req.method == "PATCH":
            body = json.loads(req.post_data); rows = [r for r in t if match(r, q)]
            for r in rows: r.update(body)
        elif req.method == "DELETE":
            rows = [r for r in t if match(r, q)]
            for r in rows: t.remove(r)
            if m.group(1) == "events":  # on delete cascade
                gone = {r["id"] for r in rows}; pids = {p["id"] for p in DB["posts"] if p["event_id"] in gone}
                for k in ("posts", "comments"): DB[k][:] = [x for x in DB[k] if x.get("event_id") not in gone]
                for k in ("likes", "reports"): DB[k][:] = [x for x in DB[k] if x["post_id"] not in pids]
        if single:
            if len(rows) != 1: return route.fulfill(status=406, headers=hdr, body=json.dumps({"code": "PGRST116", "message": "JSON object requested, multiple (or no) rows returned", "details": "", "hint": None}))
            return route.fulfill(status=200, headers=hdr, body=json.dumps(rows[0]))
        return route.fulfill(status=200 if req.method == "GET" else 201, headers=hdr, body=json.dumps(rows))
    return route.fulfill(status=404, headers=hdr, body="{}")

errors = []
def wire(ctx, name):
    ctx.route("https://mock.supabase.co/**", handle)
    ctx.route(re.compile(r"wss?://mock\.supabase\.co/.*"), lambda r: r.abort())
    p = ctx.new_page()
    p.on("pageerror", lambda e: errors.append(f"[{name}] {e}"))
    p.on("console", lambda m: m.type == "error" and "WebSocket" not in m.text and "realtime" not in m.text.lower() and errors.append(f"[{name} console] {m.text}"))
    return p

def shot(p, n): p.screenshot(path=f"{SHOTS}/{n}.png", full_page=True)

with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    mobile = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)

    # ── host ──
    hc = b.new_context(**mobile)
    hc.add_init_script(f"localStorage.setItem('sb-mock-auth-token', {json.dumps(json.dumps(session(HOST, False, 'corinne@example.com')))})")
    h = wire(hc, "host")
    h.goto(APP); h.wait_for_selector("text=Plan an event"); h.wait_for_timeout(500); shot(h, "01-home")
    h.click("a.act.v"); h.wait_for_selector("text=Plan a new event"); shot(h, "02-my-events")
    h.click("text=Plan a new event")
    h.fill("#p-name", "Maya & Leo's Engagement"); h.fill("#p-host", "Maya & Leo")
    h.click("text=Next: design the frame"); h.wait_for_timeout(1200); shot(h, "03-frame")
    h.click("[data-font=vibes]"); h.fill("#w-line2", "Austin, Texas"); h.click("[data-sw='3']"); h.wait_for_timeout(800)
    h.click("text=Get the blank template"); h.wait_for_timeout(500); shot(h, "04-template"); h.click("text=Done")
    h.click("text=Next: the schedule"); h.click("text=＋ Add a moment")
    h.fill("[data-sl='1']", "Toasts"); h.fill("[data-st='1']", "20:30")
    h.click("text=Next: review"); shot(h, "05-review")
    h.click("text=Create my event"); h.wait_for_selector("text=You're all set!"); shot(h, "06-qr")
    ev = DB["events"][0]; print("event created:", ev["slug"], ev["frame"]["font"], ev["frame"]["line2"], ev["schedule"])
    link = APP + "#/e/" + ev["slug"]

    # ── guest ──
    gc = b.new_context(**mobile)
    g = wire(gc, "guest")
    g.goto(link); g.wait_for_selector("text=Join the event"); g.wait_for_timeout(800); shot(g, "07-join")
    g.fill("#gname", "Priya"); g.click("text=Join the event"); g.wait_for_selector("text=Add from your camera roll"); g.wait_for_timeout(600); shot(g, "08-capture")
    g.set_input_files("input[data-up=draft][capture]", "/tmp/test.jpg"); g.wait_for_selector("text=Add a caption", timeout=2000) if False else g.wait_for_selector("#caption")
    g.fill("#caption", "Here we go!"); shot(g, "09-photo-draft")
    g.click("button[data-a=post]"); g.wait_for_selector("text=Event feed"); g.wait_for_timeout(800); shot(g, "10-feed")
    print("posts after photo:", len(DB["posts"]), "files:", [k for k in FILES])
    # video
    g.click("[data-tab=cam]"); g.set_input_files("input[data-up=draft]:not([capture])", "/tmp/test.webm"); g.wait_for_selector("#caption"); g.wait_for_timeout(500); shot(g, "11-video-draft")
    g.click("[data-t=host]"); g.click("button[data-a=post]")
    g.wait_for_selector("text=Event feed", timeout=20000); g.wait_for_timeout(1000)
    vid = [p for p in DB["posts"] if p["kind"] == "video"]
    print("video post:", vid and (vid[0]["media_path"], len(FILES["media/" + vid[0]["media_path"]][0]), "bytes", "to_host", vid[0]["to_host"]))
    g.click("button[data-like]"); g.wait_for_timeout(300); print("likes:", len(DB["likes"]))
    g.locator("button[data-cm]").first.click(); g.wait_for_selector("[data-cmin]")
    g.fill("[data-cmin]", "Best night ever"); g.press("[data-cmin]", "Enter"); g.wait_for_timeout(500)
    g.fill("[data-cmin]", "Love you two"); g.press("[data-cmin]", "Enter"); g.wait_for_timeout(500); shot(g, "11b-comments")
    print("comments:", [c["body"] for c in DB["comments"]])
    g.click("[data-tab=mine]"); g.wait_for_timeout(500); shot(g, "12-mine")
    g.click("[data-tab=time]"); g.wait_for_timeout(500); shot(g, "13-timeline")

    # second guest reports
    g2c = b.new_context(**mobile); g2 = wire(g2c, "guest2")
    g2.goto(link); g2.fill("#gname", "Sam"); g2.click("text=Join the event"); g2.wait_for_selector("text=Add from your camera roll")
    g2.click("[data-tab=feed]"); g2.wait_for_selector("[data-report]"); g2.click("[data-report]"); g2.click("#yes"); g2.wait_for_timeout(400)
    print("reports:", len(DB["reports"]))
    g2.reload(); g2.wait_for_selector("[data-tab=feed]"); g2.click("[data-tab=feed]"); g2.wait_for_selector(".cmpeek"); shot(g2, "13b-peek"); g2.locator(".cmpeek").first.click(); g2.locator("[data-cmrep]").first.click(); g2.wait_for_timeout(400)
    print("comment reports:", len(DB["comment_reports"]))

    # host sees it
    h.reload(); h.wait_for_selector("text=What guests sent"); h.wait_for_timeout(800); shot(h, "14-host-inbox")
    print("host inbox rows:", h.locator(".irow").count(), "reported chips:", h.locator(".chip.r").count(), "sent chips:", h.locator(".irow .chip:has-text('Sent to you')").count())
    h.locator("[data-hide]").first.click(); h.wait_for_timeout(400); print("hidden:", [p["hidden"] for p in DB["posts"]])
    h.click("text=Edit the event"); h.wait_for_selector("text=Edit event"); h.wait_for_timeout(800); shot(h, "14b-edit")
    h.fill("#p-host", "Maya and Leo"); h.locator("button[data-a=create]").last.click(); h.wait_for_selector("text=What guests sent")
    print("edited host name:", DB["events"][0]["host_name"])
    h.click("text=End the event now"); h.click("#yes"); h.wait_for_timeout(500); shot(h, "15-host-ended")
    print("status:", ev["status"])

    # guest after end
    g.reload(); g.wait_for_timeout(1200); g.click("[data-tab=cam]"); g.wait_for_timeout(300); shot(g, "16-guest-ended")
    print("guest cam after end shows retired:", g.locator("text=This frame is retired").count())

    # host deletes the event
    h.click("button[data-a=delete]"); h.wait_for_selector("#delname"); shot(h, "16b-delete-confirm")
    print("delete button starts disabled:", h.is_disabled("#yes"))
    h.fill("#delname", "delete"); h.click("#yes"); h.wait_for_selector("text=No events yet"); shot(h, "16c-deleted")
    print("after delete — events:", len(DB["events"]), "posts:", len(DB["posts"]), "comments:", len(DB["comments"]), "media files:", len([k for k in FILES if k.startswith("media/")]))
    g.reload(); g.wait_for_selector("text=We couldn't find that event"); print("guest link after delete: not found")

    # sign-in screen (signed out)
    sc = b.new_context(**mobile); s = wire(sc, "signin"); s.goto(APP + "#/host")
    s.wait_for_selector("text=Create your host account"); shot(s, "17-create-account")
    s.click("[data-m=in]"); s.fill("#em", "a@b.co"); s.fill("#pw", "wrongpass"); s.click("#go"); s.wait_for_selector("text=don't match"); shot(s, "18-wrong-password")
    s.click("[data-m=forgot]"); s.click("#go"); s.wait_for_selector("text=Check your email"); shot(s, "19-forgot")
    s.click("button[data-m=in]:has-text(\"Back\")"); s.fill("#pw", "goodpass1"); s.click("#go"); s.wait_for_selector("text=My events"); shot(s, "20-signed-in")
    sc2 = b.new_context(**mobile); u = wire(sc2, "signup"); u.goto(APP + "#/host/new"); u.wait_for_selector("text=Create your host account")
    u.fill("#em", "new@b.co"); u.fill("#pw", "short"); u.click("#go"); u.wait_for_selector("text=at least 8"); u.fill("#pw", "longenough1"); u.click("#go"); u.wait_for_selector("text=Plan your event"); shot(u, "21-signed-up")
    b.close()

print("ALL POSTS:", [(p["kind"], p["guest_name"], p["in_feed"], p["to_host"], len(FILES.get("media/"+p["media_path"],(b"",))[0]), FILES.get("media/"+p["media_path"],(0,""))[1]) for p in DB["posts"]])
print("ERRORS:", errors or "none")
