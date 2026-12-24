# Sharing Flat Planner

Build the package (needs Node 20+):

    cd app
    npm install
    npm run package

Result: `app/share/FlatPlanner.zip` (about 4 MB).

| What | How a friend uses it |
|---|---|
| **FlatPlanner.html** (inside the zip) | Double-click. Works offline, in any modern browser, also on a phone. |
| **website/** folder (inside the zip) | Upload to any static host, e.g. drag it onto https://app.netlify.com/drop, and share the link. |
| Short link (menu → Share → Copy link) | Only for flats published in Online, on the hosted version. Flats kept only in the browser have no link. |
| Project file (Export project) | A `.json` with all flats and layouts; the friend uses Import project. |
| One flat (My flats → export) | A `.flat.json` with plan image and traced geometry. |

Everything a user creates is stored in their own browser (localStorage).

## Publishing the site

1. Host: Netlify, Vercel or Cloudflare Pages, connected to the repository. Base folder `app`, build command `npm run build`, publish folder `app/dist`.
2. Environment variables on the host: `VITE_SITE_URL` (the public address, e.g. `https://example.com`), `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. `VITE_SITE_URL` (on Vercel the production address is used without it) adds the canonical link, the preview picture for messengers and `sitemap.xml`; change it and rebuild when the domain changes.
4. Add the site to Google Search Console and submit `sitemap.xml`.

## Before strangers use Online

1. Supabase → Authentication → Sign In / Providers → Email: switch **Confirm email** on, minimum password length 8.
2. Supabase → Authentication → URL Configuration: **Site URL** and **Redirect URLs** = the public address of the site. The links in the letters lead there.
3. Supabase → Authentication → Emails → SMTP: add your own mail service. The built-in one sends only a few letters an hour and is not meant for a public site.
4. Publish this version of the app, then run `app/supabase/production.sql` in the SQL editor (closes the old sign-up, adds account deletion, reports and the limit of 20 flats per account).
5. Set `VITE_FEEDBACK_URL` on the host (a form, a Telegram chat or `mailto:`); without it "Send feedback" opens the GitHub issues.
6. Look at the table `reports` from time to time.

The site must be served from the root of its domain. `public/404.html` is picked up by the hosts above by itself.
