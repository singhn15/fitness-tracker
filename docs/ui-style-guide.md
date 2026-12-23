# UI style guide

Instructions for making an app look and feel like the Fitness dashboard. Copy this file into the other project (for
example as `docs/ui-style-guide.md`) and tell Claude Code: "Follow docs/ui-style-guide.md for all UI work." It stands on
its own and works with any framework; the snippets use React and Tailwind 4.

## The idea

Calm, dark and quiet, so the content is the only loud thing. One accent color. One moment of richness per page, usually at
the top. Everything else is plain cards, hairline borders and good type.

- Dark mode only. Set `color-scheme: dark` so native controls match.
- Depth comes from surface color, not shadows. Only floating things (tooltips, menus) get a shadow.
- If an element doesn't help someone read, decide or act, leave it out.

## Tokens

```css
@theme {
  --color-page: #0b0c0f;    /* behind everything */
  --color-card: #14161b;    /* cards */
  --color-raised: #1d2027;  /* hover, selected, tooltips */
  --color-line: #262a32;    /* borders, gridlines, dividers */
  --color-ink: #eef0f3;     /* main text */
  --color-sub: #a0a6b1;     /* secondary text, labels, axes */

  --color-blue: #338ced;    /* the accent, and the first chart series */
  --color-orange: #e76624;  /* second series */
  --color-aqua: #00a888;    /* third series */
  --color-violet: #9887ef;
  --color-yellow: #d28e05;
  --color-gray: #6b7280;    /* "other" */

  --color-good: #0aac23;    /* status only, always beside an icon or words */
  --color-warn: #fbb315;
  --color-bad: #dc3c3d;
  --color-good-text: #53c556;
  --color-bad-text: #f08a80;
}
```

Not using Tailwind? Put the same names on `:root` as plain CSS variables.

Color rules:

- Text is `ink` or `sub`, never a series color. Put a colored dot or line beside the text instead.
- Blue, orange and aqua are safe together for color-blind readers. Past three series, group the rest as gray "Other".
- A thing keeps its color everywhere, whatever filter is on.
- Status colors mean good, caution or bad. Never use them for decoration or an ordinary series.
- Amounts on one scale use a single-hue ramp, low to high: `#1757ac #257de0 #519ced #84b9f3 #cce3fd`.
- Exception: named levels people know by color, such as heart rate zones, get one color each, in this order: `#8b93a1`,
  blue, aqua, yellow, `#e24d8b`. Always show the name beside the color.

## Type

Geist, falling back to `system-ui, sans-serif`. Two weights: 400 and 500, plus 600 for page titles and big numbers.

| Use | Style |
|---|---|
| Page title | 24px, 600, slightly tight tracking |
| Card title | 15px, 500 |
| Big number | 24px, 600, slightly tight tracking |
| Hero number, one per page at most | 60px, 600 |
| Body, labels, notes | 14px, 400 (labels and notes in `sub`) |
| Chart axis | 12px, `sub` |

Use `tabular-nums` in tables and lists of numbers so digits line up, but not on big standalone numbers. Sentence case
everywhere. No all-caps labels.

## Layout

- Content is at most 1320px wide and centered, with a 208px sidebar on the left that stays in place.
- On phones the sidebar becomes a fixed bottom tab bar with icons over small labels. Leave space so it covers nothing.
- Page padding: 32px on desktop, 16px on phones.
- Gap between cards: 16px. Between page sections: 32px.
- Most rows are two equal cards. Summary numbers sit in a row of four, two by two on phones. A main card may take two
  thirds beside a one-third card.
- Page header: title and an optional one-line note on the left, page controls on the right.
- Avoid large empty areas inside a card. If neighbors differ a lot in height, rearrange them.
- Nothing scrolls sideways, except a wide figure inside its own container.

## Components

**Card.** `rounded-2xl border border-line bg-card p-5`. No shadow. Interactive cards may lighten their border slightly on
hover. Never put a card inside a card; use a divider.

**Stat.** Label in `sub`, the big number, then an optional `sub` note. That's all.

**Change.** An arrow plus the amount, green when the change is good and red when bad, then what it's compared with in
`sub`: "↓ 4 bpm vs the period before". Falling can be good, so color by meaning, not direction.

**Segmented control.** For ranges and modes that affect the whole page: a `rounded-xl border bg-card p-1` box holding
`rounded-lg px-3 py-1.5` options. Selected is `bg-raised text-ink`, the rest `text-sub`. Filters inside the content use the
same options without the box. Keep the choice in the URL.

**Navigation item.** Icon (18px, Lucide) and label. The active one has a `raised` pill that slides between items.

**List row.** Divided by hairlines, 12px vertical padding, the whole row clickable, `bg-raised` on hover. Name and details on
the left, right-aligned numbers on the right.

**Button.** `rounded-xl border border-line px-3 py-2`, `bg-raised` on hover. While working, say so in the label
("Syncing…").

**Form field.** Label above in `sub`, then `rounded-lg border border-line bg-page px-3 py-2`, so fields look set into the card.
Show an error as one plain sentence beside the button.

**Meter.** 6px tall and fully rounded. The track is the fill color at 20% mixed into the card.

**Split bar.** Shows parts of a whole: 8px tall, rounded parts, 2px gaps, with a legend below giving name, amount and share.

**Empty state.** One plain sentence saying why it's empty and what would fill it. Centered, `sub`.

## The hero moment

One card per app may be special: a large ring or number that answers the page's main question, with a soft glow behind it
in its status color. Make the glow a blurred circle at about 13% opacity, tucked into a corner. Beside it, one plain
sentence saying what the number means, then the parts behind it. Offer "How this works" as a disclosure.

## Charts

- Lines are 2px and rounded at the ends. Bars are at most 24px wide with rounded tops. Area fills fade from 18% to nothing.
- Only horizontal gridlines, solid, in `line`. No vertical ones, no dashes, no chart border.
- Axis values are round numbers in short form: 8h, 6 AM, 15K. Never let a label wrap.
- Noisy data: daily values as faint 4px dots, with a 7-day average as the line. For long ranges, group by week or month.
- Draw uneven dates at their true spacing.
- Never use two different vertical scales on one chart. Make two charts.
- Hovering shows a vertical line and a tooltip (`raised`, hairline border, small shadow) with values first and names after.
  Related charts share the hover position.
- Two or more series need a legend. One series doesn't, because the title already names it.
- Every chart card has a small icon button that swaps the chart for a table of the same numbers.
- Under the title, one short sentence says what the measure means or which direction is good.
- If lower is better, such as pace, flip the axis so up always means better, and say so.

## Motion

Little and purposeful. The hero ring draws in over 0.9 seconds and the navigation pill slides. Hover changes fade over about
150ms. No entrance animations on cards or lists, and no animated charts. Respect `prefers-reduced-motion`.

## Words

- Plain, short and direct: "You are behind on sleep", not "Sleep deficit detected".
- Pair a finding with the number behind it, then one thing to do about it.
- Say what isn't known. Show a dash for missing data, never a zero.
- No exclamation marks, emoji or cheerleading.

## Accessibility

- Body text must reach 4.5:1 contrast. The tokens above do.
- Every control works from the keyboard and shows a 2px blue focus outline.
- Icon-only buttons have an accessible name. Decorative icons are hidden from screen readers.
- Never rely on color alone: add a word, icon or position.

## Before calling it done

Take screenshots at 1440px and 390px wide and check: no sideways scroll, no wrapped axis labels, no cut-off names, no big
empty areas, and sensible empty states.

## Reference code

In the Fitness project: tokens in `web/app/globals.css`, basic components in `web/components/ui.tsx`, charts in
`web/components/chart.tsx`, round axis values in `web/lib/axis.ts`, navigation in `web/components/nav.tsx` and the ring in
`web/components/ring.tsx`. If the other project uses React and Tailwind 4, copy these files instead of rebuilding them.
Charts need `recharts`; the ring and navigation need `motion` and `lucide-react`.
