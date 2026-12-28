---
name: streammochi-frontend
description: >-
  Guides UI, CSS, client-side JavaScript, carousel, StreamElements Studio Simulator,
  mobile layout (390x844), and accessibility work on the StreamMochi website. Use
  whenever editing assets/css/style.css, assets/js/site.js, scripts/lib/simulator.mjs,
  HTML templates in scripts/build.mjs, or public/{login,profile,admin}/*.html.
---

# StreamMochi Frontend & Simulator Skill

## Key Files
- `assets/css/style.css` — Sky Mochi & Strawberry design tokens (`--bg`, `--surface`, `--cream`, `--sky`, `--berry`, `--mint`, `--ink`).
- `assets/js/site.js` — UTM persistence, category filter pills, auto-forwarding carousels, bundle calculator, sticky buy bar, modal fallbacks, and silent `/api/auth/me` header hydration.
- `scripts/lib/simulator.mjs` — Split OBS-style live stream preview canvas + StreamElements-style collapsible `<details>` Custom Fields sidebar for all 6 categories.
- `public/login/index.html`, `public/profile/index.html`, `public/admin/index.html`, `public/admin/addons.html`.

## Non-Negotiable UI Rules & Gotchas
1. **Header button contrast:** `.header-nav a` overrides text color; always keep `.header-nav a.btn-dark` specifying `#FFFFFF` text on `var(--ink)`.
2. **`[hidden]` safety:** Keep `[hidden] { display: none !important; }` so flex/grid rules never expose hidden controls (such as `#category-page-link`).
3. **Prevent grid blowout on mobile (`<=900px`):** Always use `grid-template-columns: minmax(0, 1fr)` on `.product-hero` and `min-width: 0; max-width: 100%;` on carousel/thumbnail wrappers so horizontal 12-item thumbnail strips never widen the page past `390px`.
4. **Sticky bottom bar truncation:** `.sticky-buy-info`, its inner `div`, and `span` require `min-width: 0; overflow: hidden; text-overflow: ellipsis;` so text never runs behind the `Buy Now` button.
5. **Carousels (`[data-carousel]`):**
   - Use native horizontal scroll-snap (`overscroll-behavior-x: contain`, never the shorthand) + HTML Previous/Next `<button>` controls placed before `.carousel-track` + `role="status" aria-live="polite"`.
   - Video slides hold until `ended` (fallback `15000ms` via `data-duration-ms="15000"`); image slides auto-advance every `4500ms`. Always respect `prefers-reduced-motion: reduce`, hover/focus pause, tab visibility, and open `<dialog>` modals.
   - Keep `simDialog` and `lbDialog` declared **before** calling `initCarousel()` in `assets/js/site.js`.
6. **Accordions (`<details>/<summary>`):** Never nest headings (`<h1>–<h6>`) inside `<summary>`. On mobile (`<=780px`), `simulator.mjs` pins `.viewport-col` sticky at top and opens only the 3rd accordion (`Widget Controls`) by default.
7. **Input zoom on iOS:** Keep mobile form inputs/selects/textareas at `font-size: 16px`.
8. **XSS safety:** Escape all dynamic HTML first (including inside `renderSafeMarkdown()` and `safeJsonScript()` replacing `<` with `\u003c`). Use `replaceChildren()` + `textContent` for dynamic lists inside admin/profile pages.

## Verification Checklist
1. Always consult `modern-web-guidance` before adding new HTML/CSS/client-JS patterns.
2. Run `npm.cmd run build` when templates/CSS/JS change for static `/dist` snapshots.
3. Verify **both** desktop (`1280×800`) and mobile (`390×844`): zero horizontal overflow (`scrollWidth <= 390`), 0 console errors, 0 unexpected 4xx/5xx requests, working pause/auto-advance, and crisp header spacing.
