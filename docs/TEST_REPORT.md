# ORLINA test report

The baseline was 461 passing, zero failing and 15 skipped tests across 78 Vitest files. Existing coverage includes the cart, offers, stock, checkout, admin auth, Cloudinary helpers, proof storage, WhatsApp/webhook logic, and UI hydration. The migration adds regressions for tracking lookup and proof claims and extends the existing checkout tests. No line-coverage percentage was measured.

Independent baseline browsing completed 30 successful navigations in Chrome desktop and Edge at mobile width. The homepage hydration regression did not reproduce. The first local baseline cart/search/offer requests failed because the installed Prisma native Windows engine did not match its client. A matched-engine repeat restored all sampled API responses before implementing the Rust-free Worker build.

The pre-existing full workflow script creates orders and product records. Its write paths require a disposable database. A read-only sample can exercise real catalog reads and price quotes. Full checkout, admin writes, callback delivery and browser coverage beyond Chrome/Edge remain release gates.

Final local suite after the toolchain update reported **466 passed, zero failed, 15 skipped** across 79 files. Lint and TypeScript checks passed. Wrangler dry-run and local workerd storefront smoke passed. The deployed preview also returned 200 for home, shop, checkout, tracking, offers, settings and a versioned asset, and 403 for admin login and order creation. A live read-only quote returned an authoritative cart line and `Cache-Control: no-store`. Chrome desktop and mobile-view Edge completed ten preview navigations across home, shop, a product, checkout and tracking without page errors.

GitHub CI revealed that the old database safety test expected a real production variable even when destructive integration cases were skipped. The guard now uses synthetic connection strings in its regression case and explicitly sets both Prisma connection variables to the isolated test target for schema setup.
