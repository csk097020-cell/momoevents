# Momentary Momentos Events

A web app (PWA) for events. The host designs a frame and puts a QR code at the door. Guests scan it, shoot photos and 10-second videos inside the frame, and post them to a live feed only that event sees. There's no app to download. When the event ends, the frame retires and the feed becomes an album. The album later closes.

- **Host:** create an account with email and password → plan the event (details, frame, schedule) → QR code → live inbox, hide posts, end the event, download everything.
- **Guest:** scan → first name → capture (framed in the browser) → post / send to host / save to phone → feed, likes, report, my momentos, timeline.

Built with Vite and plain JavaScript on Supabase (database, storage, anonymous guest sign-in, realtime), and published to GitHub Pages.

- Setup: see [SETUP.md](SETUP.md)
- Database and security rules: `supabase/setup.sql` (tested against Postgres with `supabase/test/`)
- Run locally: `npm install`, then `VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… npm run dev`
- Click-through test: `tests/e2e.py` (Playwright, uses a stand-in backend)
