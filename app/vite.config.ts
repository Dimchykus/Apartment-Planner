import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** The public address of the site: VITE_SITE_URL, or on Vercel the address of the production site, which the host tells the build. */
function siteUrl(mode: string): string {
  const own = loadEnv(mode, process.cwd()).VITE_SITE_URL, vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return (own || (vercel ? 'https://' + vercel : '')).replace(/\/+$/, '')
}

/** What search engines and link previews need to be absolute. */
function seo(site: string): Plugin {
  return {
    name: 'seo',
    apply: 'build',
    transformIndexHtml: () => site ? [
      { tag: 'link', attrs: { rel: 'canonical', href: site + '/' } },
      { tag: 'meta', attrs: { property: 'og:url', content: site + '/' } },
      { tag: 'meta', attrs: { property: 'og:image', content: site + '/og.png' } },
      { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
      { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
    ] : [],
    generateBundle() {
      if (!site) this.warn('VITE_SITE_URL is not set: no canonical link, preview picture or sitemap.xml')
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nAllow: /\n' + (site ? `\nSitemap: ${site}/sitemap.xml\n` : '') })
      if (!site) return
      const about = ['about.html', 'about-uk.html'], langs = `<xhtml:link rel="alternate" hreflang="en" href="${site}/about.html"/><xhtml:link rel="alternate" hreflang="uk" href="${site}/about-uk.html"/>`
      const urls = [`<url><loc>${site}/</loc></url>`, ...about.map((p) => `<url><loc>${site}/${p}</loc>${langs}</url>`), `<url><loc>${site}/privacy.html</loc></url>`]
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n  ${urls.join('\n  ')}\n</urlset>\n` })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), seo(siteUrl(mode))],
}))
