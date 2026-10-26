# OneBranding landing page

This implementation supersedes the earlier 14-section design and the notes in `landing-redesign-audit.md`.

The public page is available at `/` and `/home`. All workspace CTAs use `/login`. Authentication, dashboard and backend behavior are unchanged.

## Design

The page now opens with a separate product-led hero, followed by the previous nine sections. Those sections tell one story: introduction, scattered work, connection, understanding attendance, following task progress, reviewing payroll, practical outcomes, product preview and closing invitation. The refined treatment adds a framed 3D hero, editorial chapter labels, a three-step explanation, specific benefits and a designed illustrative product preview. It keeps Poppins, blue accents, restrained borders and saved/system appearance preferences.

## Editing content

`frontend/src/pages/home/content.js` holds the story, benefits, feature names, screenshot entries and captions. Set a screenshot entry's `image` to a public path such as `/screenshots/attendance.webp`, then supply its `alt` and `caption`. The three categories are Overview, Attendance and Payroll. Missing or failed images show a labeled illustrative workspace. No sample preview writes application data.

## Rendering

`scene.jsx` is lazy loaded and owns one WebGL renderer. It renders the three procedural objects once into one shared sticky stage. On desktop the stage travels beside all seven story chapters; on mobile a compact stage stays at the bottom of the story viewport. At the final chapter it scrolls away with the story, before the product preview. A single CSS fallback occupies that same stage. `models.js` owns geometry, textures and disposal; `timeline.js` owns deterministic forward/reverse chapter interpolation and camera fitting. The camera stays mostly fixed while the objects separate and align.

No particles, bloom, external models or asset services are required. DPR is capped at 1.5 desktop and 1 mobile. Rendering stops offscreen, while paused, with reduced motion, and when the document is hidden. Reduced motion uses stable chapter states. CSS artwork remains available during loading, WebGL failure, shader failure or context loss. Cleanup disposes geometry, materials, textures, renderer and listeners.

## Validation — 25 October 2026

- 25 frontend tests pass, including timeline direction, anchor/end behavior, camera fitting and alignment.
- Changed JavaScript passes ESLint with zero warnings; changed sources pass Prettier checks.
- Production build and existing application/route bundle budgets pass. Initial JS is 79,154 bytes gzip. The separately loaded scene is about 149.46 kB gzip; Vite emits its standard advisory for a chunk over 500 kB raw.
- Checked light and dark layouts at 375, 768, 1024 and 1440 CSS pixels; also 844x390 landscape and 720x500 narrow reflow. No horizontal overflow was found. Narrow layouts reserve artwork below copy; the 720x500 case was corrected after testing. Reflow emulation is not a full native browser zoom audit.
- Verified mobile dialog opening, Escape, scroll restoration and trigger focus restoration. Verified tab arrow/End selection and one visible tabpanel.
- Verified forward/reverse scrolling, pause, system reduced motion, WebGL unavailable fallback, context loss/recovery and route cleanup/return. `/home` renders the same six sections with one canvas.
- Shared-stage sample: 14 draw calls / 2,378 triangles per frame. Resource counts stayed at 12 geometries and 4 textures. The earlier multi-viewport implementation averaged 16.66 ms between animation frames in a 90-frame sample; frame timing was not rebenchmarked after replacing it with the shared stage. These are headless desktop observations, not physical mobile GPU benchmarks.

Screenshots are saved in the task visualization folder, including `landing-final-desktop.png`, `landing-final-product.png`, `landing-final-mobile.png`, `landing-final-mobile-full.png`, both-theme hero captures and individual story chapters. Full-page captures represent the current canvas state; chapter captures document the scroll-driven compositions.

No deployment was performed.

## Continuous story stage refinement

The same canvas DOM node is preserved through forward/reverse scrolling and viewport resizing. There are no repeated section canvases or copies of the 3D composition. Chapter poses continue to interpolate from native scroll position; the stage moves through CSS sticky positioning rather than accumulated scroll deltas.

Verified at 375, 768, 1024 and 1440 pixels in both themes, plus 844x390 landscape: one canvas, no horizontal overflow, and stable sticky-stage coordinates while the story scrolls. Verified pause, reduced motion, context loss/recovery, route cleanup/return and offscreen suspension. Tests (25), changed-code lint, formatting, build and bundle checks pass. New screenshots use the `continuous-` filename prefix in the task visualization folder. No WebGPU migration, XR sessions or externally generated models were needed for this browser scroll interaction.

## Expanded problem and solution chapters

Three additional chapters show concrete capabilities through the same persistent objects. Attendance moves to the foreground and receives a dimensional check-in marker; tasks come forward with three status lanes and a token that advances with scroll; payroll comes forward with separated layers that settle back into the combined workspace. Short friction/solution comparisons and workflow lines explain each visual in HTML. Scene captions and chapter numbers follow the timeline. Content and scene order share the content configuration.

Validation for this expansion: 26 frontend tests (82 assertions), changed-code ESLint with zero warnings, Prettier, production build and bundle budgets pass. Initial JS is 79,169 bytes gzip; the lazy scene is 150.30 kB gzip. Browser checks covered light and dark at 375, 768, 1024, 1440, landscape 844x390 and reflow 720x500, with nine sections, one persistent canvas and no horizontal overflow. Verified forward/reverse chapter traversal, pause, reduced-motion payroll composition, context loss/recovery and route cleanup/return. Sample renderer counters were 21 calls, 4,370 triangles, 17 geometries and four textures. New desktop and mobile screenshots use the `expanded-` filename prefix. Physical mobile hardware and screen reader testing were not available.

## New leading hero

Added a new first section, `#top`, headed “Less admin. More momentum.” The previous “Your workday, brought together.” opening remains intact as the second section (`#opening`) and still begins the continuous Three.js story. Its heading is now an h2 so the document retains one h1. Brand/back-to-top links reach the new top; the hero's discovery link enters the existing story.

The new hero combines large centered typography, workspace/login actions and a layered CSS 3D workspace illustration. It introduces the six existing product areas without adding another WebGL canvas, external assets, runtime dependencies or automatic motion. Hero copy and module labels are editable in `content.js`.

Checked both themes at 375, 768, 1024, 1440 and landscape 844x390. Confirmed no horizontal overflow, one h1, the correct first/second section order and the discovery anchor reaching the retained opening with one canvas. Desktop/mobile evidence: `new-hero-desktop.png` and `new-hero-mobile.png` in the visualization folder. All 26 frontend tests and changed-code lint pass.

## Content, CTA and hero refinement

Rewrote the complete public-page copy around attendance visibility, task progress and understandable payroll review. The hero now reads “Your team. Working as one.” and names the product's actual workflows in the supporting sentence. Primary CTAs consistently say “Open your workspace” and continue to route to `/login`; secondary links explain the story or product preview. The closing block clarifies that access uses an existing OneBranding account.

Updated all story headings, problem/solution comparisons, workflow descriptions, scene captions, preview captions and illustrative module descriptions. Replaced the previous all-encompassing “Everything you need” claim with an invitation to explore specific views. Updated page/search/social metadata. The hero has a clearer audience line, a less steep 3D angle, better two-line mobile headline fitting, and more room for the illustration and its labels. No extra canvas or dependency was added.

Verified light/dark at 375, 768, 1024, 1440 and landscape 844x390: no horizontal overflow, one active preview panel, and the new primary CTA label. Verified the secondary hero link reaches `#opening` and the primary CTA reaches `/login` with canvas cleanup. All 26 tests (82 assertions), changed-code ESLint, formatting, build and bundle budgets pass. Initial JS is 79,156 bytes gzip and the scene is 150.31 kB gzip. Screenshots: `content-final-desktop.png`, `content-final-mobile.png`, `content-final-closing.png`. UI/UX skill reference guidance was available; its optional local search runner was absent from the installed package.

## Responsive sizing adjustment

The small-screen hero workspace illustration now scales to the available content width with a fluid CSS scale, so its frame stays inside narrow viewports as well as standard mobile widths. Visual layout checks covered 320, 375, 768, 1024 and 1440 px plus 844x390 landscape. Header, hero, preview frame and floating stage stay within the page width; preview tabs and navigation retain their layout. Responsive captures use the `responsive-` filename prefix in the visualization folder.
