/**
 * "Build your own basket" is switched off for now. All of its code (page, Builder, CUSTOM cart lines,
 * pricing, admin bases/items) is kept intact: flip this to `true` to bring the feature back
 * (also re-add the nav/footer/home links and the /build sitemap entry, which are gated by this flag).
 * While off, /build redirects (temporary 307) to the baskets catalogue and is absent from the sitemap.
 */
export const BUILDER_ENABLED = false;
