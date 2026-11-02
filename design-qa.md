**Comparison Target**

- Source visual truth: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-6bf6ef6c-fe75-46ec-bff3-725996e89111.png` (open mobile navigation reference), supported by `codex-clipboard-34ac6e81-e8ff-494b-be5c-208e9f7a8e78.png` for elevated step cards and `codex-clipboard-c819ffec-0219-4dce-9e83-736872f43c25.png` for the broken mobile state.
- Latest responsive references: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-172fb748-f735-43a6-be23-1ae32c4b63b7.png` (cropped openings/filter card), `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-6ac19838-fa14-4f2a-81c3-2330bc06435f.png` (stacked supporting cards), and `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-a1b0fe2b-d95c-403b-a8c8-d3389c2ae4ac.png` (oversized mobile ticker).
- Card-alignment references: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-6232504e-2b08-408e-8091-251017c933f7.png` (alternating vacancy-card spacing and action alignment) and `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-7ab1012b-97bb-4f85-8c26-f09acc5ca6e5.png` (mobile title/count spacing).
- Surface/footer references: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-6fe33207-69d6-48d6-b32c-a89dcf76ba99.png` (unwanted green card backing/edge) and `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-936a1b10-d1a1-4f5d-a735-fe401e9acd20.png` (oversized, wrapping footer with overlapping back-to-top control).
- Final spacing reference: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-da49c46c-8f4a-4a18-b47f-b8661ab648dc.png` (mobile navbar visually touching the hero/content region).
- Single-vacancy ticker references: `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-20653b43-fa55-4a49-8401-c6e328816111.png` (one desktop vacancy rendered statically) and `C:\Users\yasht\AppData\Local\Temp\codex-clipboard-ba697ea5-c203-44a5-9765-92183c303e5f.png` (empty clipped ticker track on phone).
- Implementation: `http://localhost:4173/recruitment/`, browser-rendered in the Codex in-app browser.
- Implementation screenshot: Codex in-app browser capture, tab 1, open mobile drawer state, 2026-11-02.
- Latest implementation captures: Codex in-app browser tab 1 at 405 x 800 CSS px for the full card/action region and 320 x 800 CSS px for the narrow title/count state, device scale 1.
- Surface/footer implementation capture: Codex in-app browser tab 1 at 320 x 800 CSS px (305 px document client width), scrolled to the application-journey, campus, and footer region, device scale 1.
- Final responsive captures: Codex in-app browser tab 1 at 393 x 852 CSS px for navbar spacing/mobile drawer and 820 x 1180 CSS px for the tablet header and vacancy-card layout, device scale 1.
- Single-vacancy implementation captures: controlled browser state with exactly one `.nt-item`, captured at 1440 x 900 and 393 x 852 CSS px, device scale 1.
- Viewport and pixels: source 414 x 768 px; implementation 414 x 768 CSS px and 414 x 768 capture px at device scale 1. No density normalization was required.
- State: public home route, mobile navigation open, unauthenticated.

**Full-view Comparison Evidence**

- The implementation follows the reference composition while applying the requested DYPIU correction: full-height light overlay, rounded top identity bar, circular close control, one rounded segmented navigation group, green active state, and a bottom account action.
- The closed mobile view uses a compact white DYPIU-only header with a circular hamburger control. Search controls fit the viewport, and vacancy rows become elevated stacked cards rather than a wide table.
- Browser measurements at the mobile breakpoint showed `scrollWidth` equal to `clientWidth`; there is no page-level horizontal overflow.

**Focused Region Comparison Evidence**

- Drawer header: crest, full university name, spacing, dark surface, and close affordance preserve the reference hierarchy. The longer DYPIU name wraps to two compact lines by design.
- Navigation rows: row height, dividers, bold uppercase labels, rounded group, and green active state retain the reference structure without the unwanted black palette.
- Elevated cards: the application journey and vacancy rows use a visible green top edge, rounded corners, and stronger shadow consistent with the supplied box reference.

**Required Fidelity Surfaces**

- Fonts and typography: Plus Jakarta Sans remains the product typeface. The drawer uses bold uppercase labels and compact line heights matching the reference hierarchy.
- Spacing and layout rhythm: 10-12 px mobile gutters, 16-24 px rounded surfaces, 68 px navigation rows, compact filter gaps, and horizontally swipeable supporting sections reduce unnecessary page length.
- Colors and visual tokens: white/light-green drawer surfaces, forest text, and DYPIU green focus/active accents now use one restrained color system.
- Image quality and asset fidelity: the existing DYPIU crest is reused at native quality with `object-fit: contain`; no placeholder or generated brand asset is used.
- Copy and content: navigation labels are specific to recruitment: Home, Advertisements, Teaching Vacancies, Non-Teaching Vacancies, and Candidate Login.

**Findings**

- No actionable P0, P1, or P2 differences remain.
- [P3] The reference includes right-edge arrows in each navigation row. The implementation omits them to keep the longer recruitment labels uncluttered on narrow phones; row affordance remains clear through full-width tap targets and active styling.

**Comparison History**

- Initial mobile capture exposed the original wide table and desktop-style header density.
- Fixes applied: dedicated mobile drawer, compact closed header, no-scroll body lock, responsive vacancy cards, constrained search controls, swipeable supporting sections, stronger surface elevation, and denser applicant/admin mobile layouts.
- Post-fix evidence: 390 x 844 and 414 x 768 mobile captures showed working open/close navigation, readable stacked vacancy cards, complete filter controls, and no horizontal overflow. A 1440 x 900 regression check retained the desktop navigation and showed no horizontal overflow.
- Feedback iteration: replaced the black drawer with light-green/white surfaces, removed the orange ring from the green active form step, made a one-vacancy ticker render exactly one static item, and shortened the hero copy to “Recruitments.” The 390 x 844 browser pass confirmed matching green background/border tokens on the active step, zero horizontal overflow, and no console errors.
- Mobile overflow iteration: traced the crop to an intrinsic `1fr` grid track being widened by the swipe content. The mobile home grid now uses a constrained block layout; openings, search controls, filters, and vacancy cards measured 445 CSS px or less in a 460 px viewport (445 px document client width), with document `scrollWidth === clientWidth`.
- Swipe-card iteration: the three supporting cards now remain on one snap-scrolling row. At 460 px, the rail measured 445 px wide with three 310 px cards positioned sequentially at 12-322, 334-644, and 656-966 px, exposing the next card as a swipe cue without widening the page.
- Compact ticker iteration: the mobile ticker is 42 px high with a 28 px action control. A final 360 px pass showed wrapped classification chips, complete vacancy cards, no clipped content, and no console messages.
- Representative route audit at 360 and 460 px covered `/`, `/teaching`, `/non-teaching`, `/advertisments`, `/login`, `/admin/login`, `/forgot-password`, and `/apply`; every document/body width matched its viewport.
- Card-alignment iteration: browser measurements exposed an alternating-row specificity collision. Even cards forced the hidden serial-number cell back to `display: block` and replaced the action grid with a block, producing 44-45 px of extra height and inconsistent buttons. The zebra selector now changes only background color; all five cards hide the serial cell and use the same two-column action grid with equal tracks and 44 px controls.
- Narrow-heading iteration: a global `26px !important` title rule overrode the mobile clamp. The scoped mobile heading now wins at 17.92 px in a 320 px viewport; `CURRENT OPENINGS` and `(5 roles)` share one aligned row with an 8 px gap instead of splitting into disconnected columns.
- Whole-site spacing audit: at the effective 305 px document width, `/`, `/teaching`, `/non-teaching`, `/advertisments`, `/login`, `/admin/login`, `/forgot-password`, and `/apply` all reported `document.scrollWidth === body.scrollWidth === clientWidth`. The only elements wider than the viewport were the intentionally clipped animated ticker track and its children.
- Surface iteration: removed the separate green/orange top and side rails from vacancy, journey, category, supporting, legacy job, and KPI cards. Cards now use a single neutral `#dfe3e1` outline, preserving elevation without a colored layer appearing behind the rounded surface.
- Footer iteration: removed the orange footer stripe and dot separators, reduced mobile padding to 9 x 10 px, and organized the five links into a bordered three-column grid. At a 305 px client width the footer measured 115 px high with no overflow; all link rows measured 28 px high.
- Floating-control iteration: the back-to-top control now uses a dark-green ring with white iconography and an intersection observer hides it while the footer is visible. The final footer capture measured control opacity `0` and `pointer-events: none`, eliminating the overlap seen in the reference.
- Final spacing iteration: the compact header now has an explicit 8 px bottom margin through the tablet breakpoint. Browser geometry measured header bottom `74px` and main top `82px`, producing the requested visible separation without adding excess vertical scroll.
- Tablet comfort iteration: the compact DYPIU/hamburger header and readable vacancy-card layout now remain active through 900 px. At 820 x 1180, the page used the compact header, every vacancy row rendered as a full-width card, and `document.scrollWidth === clientWidth`.
- Final device matrix: every public route (`/`, `/teaching`, `/non-teaching`, `/advertisments`, `/login`, `/admin/login`, `/forgot-password`, `/apply`) passed at 360 x 800 Android, 768 x 1024 tablet, and 1366 x 768 laptop. Home/application also passed at 375 x 667 iPhone SE, 393 x 852 modern iPhone, 412 x 915 large Android, 820 x 1180 iPad portrait, 1440 x 900 desktop, and 1920 x 1080 wide desktop.
- Navigation interactions: mobile drawer open/close retained exact document width and body scroll lock; desktop Vacancies menu opened with `aria-expanded=true` and no overflow. Final browser console error/warning check was clean.
- Single-vacancy ticker iteration: removed the `is-static` branch and introduced a dedicated `ntsingle` track animation. The implementation renders one item only, starts it partway through the track using a negative delay, and animates from the track's right edge until the item fully exits left.
- Single-vacancy regression evidence: desktop test rendered one item with animation name `ntsingle`, moved it from 919 px to 288 px, and kept it visible. Mobile test rendered one item, initially visible at 175 px, then moved it to -10 px while it continued crossing the 117-368 px clipped track. No duplicate ticker node was present in either state.

**Primary Interactions Tested**

- Open mobile navigation.
- Close mobile navigation.
- Escape/body scroll-lock behavior is implemented.
- Responsive switch between the mobile and desktop headers.
- Vacancy data loading and mobile card transformation.

**Console Check**

- No browser console errors or warnings were reported in the final desktop/mobile verification pass.

**Implementation Checklist**

- [x] Compact DYPIU-only mobile header.
- [x] Full university name in the open drawer.
- [x] Working full-height hamburger drawer.
- [x] Bold elevated card/panel styling.
- [x] Mobile vacancy table converted to cards.
- [x] Search/filter overflow removed.
- [x] Three supporting cards converted to a touch-friendly horizontal snap rail.
- [x] Mobile ticker and action controls reduced to compact dimensions.
- [x] Alternating vacancy-card specificity conflict removed.
- [x] Every mobile vacancy card uses equal action tracks and consistent padding.
- [x] Mobile section title/count spacing normalized down to 320 px.
- [x] Decorative green/orange card rails removed across public and shared card styles.
- [x] Mobile footer reduced to a compact, structured three-column grid.
- [x] Back-to-top control restyled and prevented from overlapping the footer.
- [x] Eight-pixel navbar-to-content gap verified geometrically and visually.
- [x] Tablet breakpoint uses compact navigation and card-based vacancies through 900 px.
- [x] Final Android, iOS, tablet, laptop, desktop, and wide-desktop route matrix passed.
- [x] One-vacancy ticker moves on desktop and remains visible on mobile.
- [x] Single-vacancy state renders exactly one ticker item with no duplicate copy.
- [x] Applicant form/dashboard mobile tightening.
- [x] Admin mobile density improvements.
- [x] Production build and responsive browser checks.

final result: passed
