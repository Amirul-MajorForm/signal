# DESIGN.md: MajorView design language

This app follows the design language of **MajorView**, an internal paid-media performance dashboard. Treat this file as the source of truth for look, feel and UX. When building or changing UI:

1. Use the tokens in section 4 (copy them in as CSS variables or a theme object). Do not invent new colours, fonts, radii or shadows.
2. Build screens from the patterns and components in sections 5 to 8.
3. Check the result against the do / don't list in section 12 before finishing.

All values below are taken from MajorView's production code.

---

## 1. Character

- **Users:** agency media buyers and account leads who optimise ad campaigns daily, and sometimes show the screen to clients.
- **Job of every screen:** answer "what's wrong, how much does it matter, what should I do", fast.
- **Feel:** calm, dense, precise. A professional analytics tool, not a marketing site. Quiet chrome; loud only where something needs action.

## 2. Principles

1. **Decision first, data second.** Lead with a headline or alert ("SGD 117.96 wasted on 7 terms"), then the table that proves it. Put the suggested action next to the number ("Add as negative (exact)", "Raise bids").
2. **Progressive disclosure.** Summary tiles, then tables, then drill-downs and on-demand panels. Heavy views load only when opened.
3. **One thing at a time.** Use tabs and segmented controls instead of stacking sections. One platform, one market, one view at a time.
4. **Colour means something.** Neutral greys for structure, one accent for the brand or client, red / amber / green only for status and performance. Never decorative.
5. **Honest numbers.** Unknown or blank shows as a long dash, never 0. Say where a number comes from in small muted text.
6. **Instant feel.** Cache aggressively, show skeletons not spinners, keep the last good data on screen while refreshing.

## 3. Layout

- **Shell:** fixed left sidebar, 240px wide, plus a main column. The main column has a sticky header bar, then scrollable content made of white cards on a tinted background.
- **Spacing:** cards 14 to 20px padding, 20px between cards, about 20px page gutter (16px on phones).
- **Header bar** (sticky, `--surface` background, 1px bottom border):
  - Left: page title, 18px bold (e.g. "Brightleaf SG"), with a muted subtitle underneath.
  - Right, in one row: segmented control (e.g. markets), date-range dropdown, the date range in muted text ("Nov 19 – Nov 25"), secondary buttons, and an icon-only refresh button.
- **Sidebar** (always dark, whatever the theme):
  - Top: logo block, a 32px rounded-square icon with the accent gradient, plus the wordmark.
  - Then a small uppercase label and a full-width dropdown (e.g. client or workspace switcher).
  - Then a "MAIN MENU" label and nav items: 17px line icon + label, padding 10px 12px, radius 9px. The active item gets a lighter fill, white text, a 3px accent bar on the left edge and a 6px accent dot on the right.
  - Bottom (top border): utility items such as the dark-mode toggle.
- **Home / overview page:** sidebar visible. A greeting (40px) that types itself out with a blinking caret, a one-line intro, then a two-column grid of alert cards (one column on phones).
- **Drawers and dialogs:**
  - Side drawers slide in from the right, about 400px wide.
  - Detail charts open in a centred dialog.
  - Close button: 30 to 32px square, radius 8px, `--surface-alt` fill, "×".

## 4. Design tokens

### 4.1 CSS variables (copy as-is)

```css
:root {
  /* neutrals: light */
  --bg: #edf2f7;
  --surface: #ffffff;
  --surface-hover: #f8fafc;
  --surface-alt: #f1f5f9;
  --border: #e2e8f0;
  --border-strong: #cbd5e1;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #94a3b8;

  /* brand accent (swap per brand / client, see 4.3) */
  --accent: #2563eb;
  --accent-light: #dbeafe;
  --accent-grad-from: #2563eb;
  --accent-grad-to: #7c3aed;
  --chart: #2563eb;

  /* sidebar (always dark) */
  --sb-bg: #0d1f35;
  --sb-hover: #152a42;
  --sb-active: #1d3659;
  --sb-border: #1a3050;
  --sb-text: #7099be;
  --sb-text-active: #ffffff;
  --sb-label: #3d6080;
  --sb-accent: #3b82f6;

  /* status */
  --good: #15803d;    --good-bg: #dcfce7;
  --bad: #b91c1c;     --bad-bg: #fee2e2;
  --warn: #c2410c;    --warn-bg: #fef3c7;
  --info: #1d4ed8;    --info-bg: #dbeafe;
  --neutral: #64748b; --neutral-bg: #f1f5f9;

  /* type */
  --font-ui: 'DM Sans', system-ui, sans-serif;
  --font-display: 'Space Grotesk', 'DM Sans', sans-serif;

  /* shape */
  --r-card: 14px;
  --r-tile: 10px;
  --r-control: 8px;
  --r-nav: 9px;
  --r-badge: 6px;
  --r-pill: 999px;

  /* elevation (only for floating layers) */
  --shadow-tooltip: 0 6px 20px rgba(8, 13, 26, 0.18);
  --shadow-drawer: -12px 0 32px rgba(8, 13, 26, 0.18);
  --shadow-dialog: 0 20px 60px rgba(8, 13, 26, 0.35);
  --shadow-selected: 0 1px 3px rgba(15, 23, 42, 0.12);
}

[data-theme="dark"] {
  --bg: #080d1a;
  --surface: #111827;
  --surface-hover: #1a2235;
  --surface-alt: #162032;
  --border: #1f2d45;
  --border-strong: #2d3f5a;
  --text-primary: #f1f5f9;
  --text-secondary: #94a3b8;
  --text-muted: #64748b;
  --accent: #3b82f6;
  --accent-light: #1e3a5f;
  --chart: #60a5fa;
  --good: #34d399;    --good-bg: rgba(52, 211, 153, 0.15);
  --bad: #f87171;     --bad-bg: rgba(248, 113, 113, 0.15);
  --warn: #fbbf24;    --warn-bg: rgba(251, 191, 36, 0.15);
  --info: #93c5fd;    --info-bg: rgba(96, 165, 250, 0.15);
  --neutral: #94a3b8; --neutral-bg: rgba(148, 163, 184, 0.15);
}
```

Fonts (Google Fonts):

```html
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
```

#### Neutral options

The neutrals above are the **cool** set. Signal uses a **warm** set (cream and warm greys, closer to Claude's palette). Either is fine; pick one per product and keep it.

```css
:root {                      /* warm, light */
  --bg: #f4f2ee; --surface: #ffffff; --surface-hover: #faf8f5; --surface-alt: #f1eee9;
  --border: #e6e2db; --border-strong: #d3cdc3;
  --text-primary: #1f1d1a; --text-secondary: #57534e; --text-muted: #8f8a83;
}
[data-theme="dark"] {        /* warm, dark */
  --bg: #1a1917; --surface: #242320; --surface-hover: #2c2a27; --surface-alt: #2b2926;
  --border: #383532; --border-strong: #4a4642;
  --text-primary: #f3f1ec; --text-secondary: #b4afa6; --text-muted: #8a857d;
}
```

### 4.2 The same tokens as a JS theme object

```js
export const LIGHT = {
  bg: '#edf2f7', surface: '#ffffff', surfaceHover: '#f8fafc', surfaceAlt: '#f1f5f9',
  border: '#e2e8f0', borderStrong: '#cbd5e1',
  textPrimary: '#0f172a', textSecondary: '#475569', textMuted: '#94a3b8',
  accent: '#2563eb', accentLight: '#dbeafe', grad: ['#2563eb', '#7c3aed'], chart: '#2563eb',
};
export const DARK = {
  bg: '#080d1a', surface: '#111827', surfaceHover: '#1a2235', surfaceAlt: '#162032',
  border: '#1f2d45', borderStrong: '#2d3f5a',
  textPrimary: '#f1f5f9', textSecondary: '#94a3b8', textMuted: '#64748b',
  accent: '#3b82f6', accentLight: '#1e3a5f', grad: ['#2563eb', '#7c3aed'], chart: '#60a5fa',
};
```

### 4.3 Accent themes (options)

These are **options, not rules**. Pick one theme per product, brand, client, workspace or section, whatever helps people tell where they are. The accent drives the logo gradient, the favicon, selected controls, the sorted table header, highlights and the main chart series. The sidebar gets a matching dark tint. Neutrals and status colours never change with the theme.

Every theme below passes WCAG AA: accent text is at least 4.5:1 on white and on its own tint (and the dark-mode step on the dark surface), sidebar text is at least 4.5:1, and sidebar labels are at least 3:1. Add a theme by following the same structure and running the same checks.

| Theme | accent (light / dark) | accentLight (light / dark) | gradient | sidebar bg / hover / active / text / label / accent | Used in Signal for |
|---|---|---|---|---|---|
| Clay | #a84b28 / #e8916f | #fbeae2 / #45291d | #e07a52 to #b4442a | #2b1b14 / #3e271d / #513326 / #d8b5a6 / #9a7a6c / #e8916f | Overview (base) |
| Amber | #92650a / #e0b04a | #fbf1d4 / #3d3014 | #e0a82e to #b7791f | #261e0c / #392d12 / #4b3b18 / #d6c08f / #968356 / #e0b04a | Google Reviews |
| Blue | #2160d8 / #6ea2f7 | #dce8fd / #1c3456 | #2563eb to #7c3aed | #0d1f35 / #172c48 / #20395c / #9dbbdc / #6584a6 / #6ea2f7 | Google Search |
| Green | #0b7a4b / #45cf8f | #d4f4e3 / #173e2c | #10b981 to #047857 | #0f2618 / #143724 / #1a4830 / #9ccbac / #6a9a7a / #45cf8f | Google Trends |
| Cyan | #0b6f86 / #3fcde3 | #d2f3f9 / #153f49 | #22c3dc to #0b6f86 | #0a2229 / #0f333c / #15444e / #94cbd6 / #5f95a1 / #3fcde3 | TikTok |
| Plum | #7a35d6 / #b89bf8 | #efe6fd / #382858 | #7c3aed to #c026d3 | #23123a / #32204d / #412d60 / #c3aee0 / #8d77b3 / #b89bf8 | Instagram |
| Rose | #c0215b / #f27aa6 | #fde6ef / #4a1c30 | #f43f5e to #be185d | #2a0f1c / #3e1a2a / #522438 / #dbaabf / #a07487 / #f27aa6 | Competitor Ads |
| Indigo | #4b44d6 / #9a98f7 | #e6e6fd / #2c2a5e | #6366f1 to #4338ca | #15132e / #222042 / #302e56 / #b3b1e0 / #7d7bb0 / #9a98f7 | Brand reports |
| Slate | #475569 / #a5b4c8 | #e8ecf1 / #2a3340 | #64748b to #334155 | #151b23 / #232a34 / #323a44 / #aeb8c6 / #7a8596 / #a5b4c8 | Run history |

Hover and active sidebar shades are the sidebar background mixed 10% and 20% towards the sidebar accent. The values live in code in `lib/themes.ts`; this table mirrors them.

**How Signal uses them:** each section has its own theme, so the whole shell (sidebar tint, accent, logo, favicon) changes as you move between tools. Lists that mix tools (the Overview tool cards, run lists) tint each item with its tool's theme, so the colour also works as wayfinding. Another product could just as well use a single theme throughout.

**Earlier set:** the original Blue, Plum, Green and Teal themes (accents #2563eb, #7c3aed, #059669, #0d9488) are still valid choices. Green and Teal as originally specified reach only about 3.7:1 for small accent text on white (AA needs 4.5:1), so prefer the adjusted values above when the accent is used for text.

### 4.4 Platform badges (if the app shows ad platforms)

| Platform | Light bg / text | Dark bg / text |
|---|---|---|
| Meta | #e8f0fe / #1877F2 | #1e3a5f / #93c5fd |
| TikTok | #f0f0f0 / #010101 | #1f2937 / #f1f5f9 |
| Google | #fce8e6 / #EA4335 | #3f1d1d / #fca5a5 |
| Amazon | #fff3e0 / #b45309 | #3a2a10 / #fcd34d |

### 4.5 Chart colours

- Main series: `--chart` (the accent).
- Extra series, colour-blind safe: blue #2563eb, amber #d97706, emerald #059669.
- Platform colours (Meta #1877F2, Google #EA4335, Amazon #FF9900) only when a chart is split by platform.

## 5. Typography

- **DM Sans** for UI and body text. **Space Grotesk** for headings, big numbers, labels and table headers.
- Scale (dense: most text is 11 to 13px):

| Use | Size | Font / weight | Notes |
|---|---|---|---|
| Greeting | 40px | Space Grotesk 700 | letter-spacing -0.02em |
| Page / dialog title | 18 to 22px | Space Grotesk 700 | |
| KPI value | 17 to 24px | Space Grotesk 700 | |
| Card title, intro | 15 to 16px | Space Grotesk 700 / DM Sans 400 | |
| Body, nav, buttons, row names | 13 to 13.5px | DM Sans 400 to 600 | |
| Table cells, chips, notes | 12px | DM Sans 400 to 600 | most common size |
| Labels, table headers | 10 to 11px | Space Grotesk 600 to 700 | UPPERCASE, letter-spacing 0.05 to 0.1em, `--text-muted` |

- **Numbers:** right-aligned in tables, in `--text-secondary`. Names left-aligned in `--text-primary`, weight 500.
- **Formats:**
  - currency "SGD 1,234.56", with whole numbers for JPY / VND / IDR and 2 decimals for costs under 100;
  - large counts compact ("48.0K", "1.2M");
  - ratios "2.45x";
  - rates "1.60%";
  - shares "47%";
  - changes "▲ 12%" / "▼ 8.9%", coloured by good or bad, not by up or down.
- **Empty value:** a long dash (U+2014), never 0.

## 6. Shape, spacing, elevation

- **Radius:** 14px cards and panels; 10 to 12px tiles and alert rows; 8 to 9px buttons, inputs and nav items; 6px small badges; pills fully round.
- **Spacing:** common gaps 6, 8, 10 and 12px; chips padding 4px 11px; table cells 6px 10px (header 8px 10px).
- **Borders, not shadows:** structure comes from 1px `--border` lines. Shadows only on floating layers (tooltip, drawer, dialog) and the selected segmented button.
- **Accent edges:** mark an alert, tile or callout with a 3 to 4px coloured left border:
  - accent colour = brand or client identity;
  - red / amber / green = status.

## 7. Components

**Segmented control** (markets, views)
- `--surface-alt` track, radius 9px, padding 3px.
- Buttons 6px 12px, 12.5px weight 600.
- Selected button: `--surface` fill, `--accent` text, `--shadow-selected`.
- Hide options that have no data.

**Chip / pill** (filters, sub-lists)
- Radius 999px, 1px border.
- Off: `--surface` fill, `--text-secondary` text.
- On: `--accent-light` fill, accent border and text.
- Put counts in the label: "Negative candidates (3)".

**KPI tile**
- Uppercase 10.5px muted label.
- Bold Space Grotesk value.
- Optional delta line underneath ("▼ 8.9% vs Oct").
- Tiles sit in an auto-fit grid, minimum 150 to 170px per tile.

**Alert row / card**
- `--surface`, 1px border, radius 10 to 12px, a 3 to 4px coloured left edge. The whole row is clickable; hover uses `--surface-hover`.
- Top line: a pill (accent text on `--accent-light`) plus muted "Market · Platform".
- Middle: the item name, 13px bold, one line with ellipsis; the full name shows on hover.
- Bottom: a 12px detail line ("Underpacing · 8 days left · S$0 of S$172.50").
- Right side: a short coloured tag ("130% paced", "CPLV ▲ 43%").

**Headline callout** (the one number that matters, e.g. wasted spend)
- Bordered box with a red 4px left edge and a red uppercase label.
- A large bold figure, then one sentence of context.
- Ends with an action link ("→ review") that jumps to the list that explains it.

**Data table** (the core component)
- Header: `--surface-alt` background, uppercase 10px Space Grotesk, sticky at the top while scrolling.
- First column (name): sticky on the left with a right border; one line with ellipsis, full text in a tooltip.
- Sorting: click any header to sort; show ↑ or ↓, and colour the sorted header in the accent.
- Crosshair hover: hovering a cell tints both its row and its column.
- Main-metric highlight: the metric that matters for each row (e.g. cost per landing page view for traffic campaigns) gets an accent-tinted band, with a small "Goal metric" key above the table.
- Expandable rows: chevron ▸ / ▾, with shorter, indented child rows.
- Inline badges next to names: "winner" (green on green-bg) and "loser" (red on red-bg).
- Inactive rows (ended, paused): greyed out (lower opacity) with a small status label.
- A bold totals row at the bottom, with a top border.
- "Show more (N left)" instead of pagination.
- Wide tables scroll sideways inside their card, never the whole page.

**Goal / target tile**
- Top line: platform badge, model badge and status ("Live" / "ENDED").
- The name in bold, with a muted subtitle and the full name underneath.
- ACTUAL (large) next to GOAL.
- A pill: "✓ 17% below goal" in green, or "! 9.3% above goal" in red.
- A trend line: "▲ 43% vs previous period".
- The flight dates in muted text.
- The top border is coloured by on or off target; ended tiles are greyed out.

**Progress / pacing bar**
- A thin rounded track.
- The fill is the progress so far, coloured green / amber / red by state.
- A vertical tick marks the expected point (time elapsed), so "ahead or behind" reads at a glance.

**Stacked share bar**
- About 110px wide: segments in the accent, amber and red (e.g. shown / lost to rank / lost to budget).
- The percentage sits beside it.

**Status pill**

| Status | Light | Dark |
|---|---|---|
| Live | #15803d on #dcfce7 | #34d399 on 15% |
| Paused | #a16207 on #fef3c7 | #fbbf24 on 15% |
| Scheduled | #1d4ed8 on #dbeafe | #93c5fd on 15% |
| Set up | #6d28d9 on #ede9fe | #c4b5fd on 15% |
| Ended | #64748b on #f1f5f9 | #94a3b8 on 15% |
| Missed | #b91c1c on #fee2e2 | #f87171 on 15% |

"On 15%" means a background of the same colour at 15% opacity.

**Buttons**
- Mostly secondary: `--surface` or `--surface-alt` fill, 1px border, radius 8px, 12 to 13px text.
- One primary button per view at most (accent fill, white text).
- Icon buttons are square, 30 to 34px.

**Charts**
- Plain SVG with light gridlines in `--border`, axis labels 10.5px muted, no frames, no 3D.
- Bars with small rounded tops; mark a partial current period with "*".
- Hover shows a tooltip card (`--surface`, border, `--shadow-tooltip`).
- Scatter or quadrant charts:
  - lightly tinted quadrants with uppercase coloured corner labels;
  - dashed median or average dividers;
  - bubble size encodes volume;
  - hovering a bubble writes its label next to it.

## 8. States

- **Loading:** `--surface-alt` skeleton blocks shaped like the content, with a slow pulse (opacity 1 to 0.4, about 1.5s). Add one muted line saying what is loading.
- **Empty:** one plain sentence in a card ("No campaign data for this period").
- **Error:** a red-tinted panel (#fee2e2 with #991b1b text) with a plain-language message and the fix ("try Refresh").
- **Partial:** show what loaded, plus a muted note ("Not loaded this time: Amazon").
- **Stale while refreshing:** keep the old data visible; never blank the screen.

## 9. Interaction

- **Summaries are clickable:**
  - a summary tile filters its list;
  - a headline callout opens the list behind it;
  - an alert opens the right page, filter and item.
- **Load on demand:** drill-downs and side panels load only when opened, are cached, and open instantly the second time.
- **Explain everything:** every metric and threshold has a one-sentence tooltip.
- **Shareable state:** state worth sharing (selected brand, page) lives in the URL; small per-person preferences in local storage.
- **Motion:** 0.12s colour transitions on hover, a 0.2s slide for drawers, the typed greeting, the skeleton pulse. Nothing else moves. Respect `prefers-reduced-motion`.
- **Accessibility:**
  - real `<button>`s;
  - `aria-pressed` / `aria-selected` on toggles and tabs;
  - `aria-sort` on sortable headers;
  - charts as `role="img"` with a text label;
  - visible focus states;
  - text contrast at WCAG AA or better.

## 10. Responsive

- Breakpoint: **768px**.
- Below it:
  - the sidebar becomes a slide-in drawer opened by a menu button in the header;
  - header controls wrap onto a second row;
  - card grids collapse to one column;
  - wide tables scroll sideways inside their card, keeping the sticky first column;
  - the page itself never scrolls sideways.

## 11. Voice and copy

- Short, plain, specific. Sentence case everywhere except small uppercase labels.
- Numbers always come with units and context: "SGD 117.96 (21% of spend) on 7 search terms with no conversions".
- Actions are verbs: "Add as exact keyword", "Raise budget, it converts well", "Negate in the other 2 campaigns".
- State the source and caveats in small muted text: "Google's estimates", "as of 22 Nov", "not affected by the date filter".

## 12. Do / don't checklist

**Do**
- Use only the tokens above. Pick an accent theme from 4.3 (or add one with the same checks) per brand, client, workspace or section.
- Lead each view with the number that matters and the action it implies.
- Use tabs or segmented controls to split content.
- Show deltas with ▲▼ coloured by good or bad.
- Keep every number one hover away from its explanation.
- Show skeletons while loading and keep stale data on screen while refreshing.

**Don't**
- Use colour for decoration, or gradients outside the logo and brand buttons.
- Add heavy shadows, glassmorphism, or very rounded "bubbly" components.
- Put emoji in data, or show 0 for unknown.
- Stack every view on one long page.
- Use full-screen spinners or blank the page on refresh.
