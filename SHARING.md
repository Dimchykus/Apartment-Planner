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

1. Run `app/supabase/production.sql` in the Supabase SQL editor (account deletion, reports, limits of 20 flats per account and 300 new accounts an hour).
2. Set `VITE_FEEDBACK_URL` on the host (a form, a Telegram chat or `mailto:`); without it "Send feedback" opens the GitHub issues.
3. Look at the table `reports` from time to time.

Accounts take any e-mail and no letters are sent, so nothing has to be set up for mail. A forgotten password can be changed only by you, in Supabase → Authentication → Users.

The site must be served from the root of its domain. `public/404.html` is picked up by the hosts above by itself.
