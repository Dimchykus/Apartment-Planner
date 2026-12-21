import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** What search engines and link previews need to be absolute. Set VITE_SITE_URL to the public address of the site. */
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
      if (site) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc></url>\n  <url><loc>${site}/privacy.html</loc></url>\n</urlset>\n` })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), seo((loadEnv(mode, process.cwd()).VITE_SITE_URL ?? '').replace(/\/+$/, ''))],
}))
