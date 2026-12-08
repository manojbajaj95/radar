# Boldcap Radar

Radar is a local workspace for reviewing people and the public signals behind their records.

## Color and type

Use the semantic shadcn variables in [the app stylesheet](apps/radar/app/globals.css). The Radar shell uses a near-black canvas, warm ivory text, and gold for selected navigation, links, and primary actions. Use the muted foreground for supporting details and the border token to divide rows and sections.

Use the serif heading token for page and profile headings. Use the sans font for controls, table rows, and body text. Use tabular numerals for counts and pagination.

## Layout and components

Use `RadarShell` for shared navigation and the main landmark. The sidebar becomes a compact header on narrow screens. Give the page heading, primary content, and any actions a consistent left edge.

Use the existing shadcn button, badge, and dialog primitives. People are listed in a table with visible status and linked-signal counts. Opening a name keeps the directory in place and presents the profile in a dialog. The URL carries the selected person so the profile can be reopened directly.

Show the source and dates alongside each signal. Use “Signal date” for when the item occurred and “First linked” for when the observation connecting it to this person first appeared. Keep notes, identifiers, and public links in clearly named sections.

On Signals, keep the on-demand Scout controls above the saved feed. Use native date and select controls with the shared field style. Show saved signals newest first, with their first-seen date, source link, and linked People. The Scout settings list uses the same source names as the run form and filters.

In Chat, keep the message composer visible while the conversation scrolls. Show research progress in the conversation, link citations to their sources, and give the save action its own review panel. Show saved research in the Person profile with the review and save dates.
