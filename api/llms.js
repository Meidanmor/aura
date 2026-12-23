// api/llms.js — /llms.txt: what the business is, for AI tools (api/_business.js writes it).
import { publishedJson } from './_published.js';
import { normBusiness, llmsText } from './_business.js';

/** The store's homepage SEO answer (title, description, logo, and `business`: Qwoo_Seo::business()), or null. */
async function homepageSeo(siteUrl) {
    // Openly's demo stores (QWOO_APP=demos): through this address's own /wp-json proxy (it knows the demo).
    const backend = process.env.QWOO_APP === 'demos' ? siteUrl : process.env.WP_BACKEND_URL;
    if (!backend) return null;
    try {
        const res = await fetch(`${backend}/wp-json/qwoo/v1/seo?path=homepage`, {
            headers: { 'x-proxy-secret': process.env.PROXY_SHARED_SECRET || '' },
            signal: AbortSignal.timeout(8000),
        });
        return res.ok ? await res.json() : null;
    } catch (e) {
        console.error('[llms.js] failed to fetch homepage SEO', e);
        return null;
    }
}

export default async function handler(req, res) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');

    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const siteUrl = `${protocol}://${req.headers.host}`;

    // Openly Bookings (one deployment for every business): the booking app's own server knows the business.
    if (process.env.QWOO_APP === 'book') {
        try {
            const r = await fetch(`${siteUrl}/__llms`, { signal: AbortSignal.timeout(8000) });
            if (r.ok) return res.status(200).send(await r.text());
            // A business that isn't open yet, or is kept out of search engines.
            if (r.status === 404) { res.setHeader('Cache-Control', 'public, s-maxage=600'); return res.status(404).send('Not found.\n'); }
        } catch (e) {
            console.error('[llms.js] bookings', e);
        }
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).send('Please try again in a minute.\n');
    }

    const [seo, productsData, categoriesData] = await Promise.all([
        homepageSeo(siteUrl),
        // The products backup the store publishes (data/*.json).
        publishedJson(siteUrl, 'data/products.json'),
        publishedJson(siteUrl, 'data/categories.json'),
    ]);
    const products = Array.isArray(productsData) ? productsData : [];
    const categories = Array.isArray(categoriesData) ? categoriesData : [];
    const b = normBusiness(seo?.business, {
        name: seo?.site_name || seo?.title || '',
        description: seo?.description || '',
        url: seo?.canonical || `${siteUrl}/`,
        logo: seo?.logo || '',
        lang: String(seo?.locale || '').slice(0, 2),
    });
    // No answer from the store: ask again later, never a file that says the business has nothing.
    if (!seo) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '120');
        return res.status(503).send('Please try again in a minute.\n');
    }
    res.status(200).send(llmsText(b, { siteUrl, products, categories }));
}
