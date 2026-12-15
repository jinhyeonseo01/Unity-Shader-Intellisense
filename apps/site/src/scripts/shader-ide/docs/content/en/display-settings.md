---
title: Settings and resets
summary: Inactive code dimming, line wrap, code zoom, recent history, resets and debug
section: analysis
order: 20
updated: 2026-12-10
aliases: [intellisense-general-tab, intellisense-cache-and-reset]
---

Open it with the **Settings** button (sliders) on the left rail. It has four parts: Editor, History and data, Reset settings, and Debug.

[![Settings panel](/images/ide-help/display.webp)](/images/ide-help/display.webp)

## Editor

- **Dim inactive code** (on by default): fades the `#if` blocks the current keywords do not compile and grays out the symbols inside them. Which blocks compile follows [Analyzer and keywords](?doc=analyzer-keywords). The same switch is at the top of the Analyzer panel.
- **Dim strength**: Light, Medium (default) or Strong, how far the dimmed code fades. Light keeps it readable in its own colors.
- **Wrap long lines** (off by default): long lines fold at the editor width, so you read them without scrolling sideways.
- **Code zoom**: the same control as the zoom at the bottom right of the editor. Wide and narrow screens each keep their own zoom; click the percentage to go back to the default.

## History and data

- **Recent history** reopens the tabs you had open and each page's state next time. History that no longer matches the site data (after a deploy changed files, for example) is dropped on its own. **Clear history** clears only this history.
- **Workspace data**: **Reset data** deletes every Workspaces file with its tabs and its shader and pass choices. It asks first and cannot be undone, so export the files you need as a ZIP before.

## Reset settings

Each button returns one group to its defaults; **Reset all** resets every group after you confirm. Workspaces files, recent history and Debug are left alone. Hover a button to see what it covers.

- **Editor**: inactive dimming and its strength, line wrap, code zoom (wide and narrow screens) and the side panel width.
- **Keywords**: the material preset, the rendering environment (platform included) and the keywords you added.
- **Shader and pass**: the shader and pass chosen for every file. To reset only the current file, use **Reset shader and pass** in the Analyzer panel.

## Debug: Runtime Trace

For developers. Turned on, it logs what the page and the analysis worker do to the browser console. It applies at once without a reload, and resets leave it as it is. When you report a problem, a console log makes the cause much easier to find.
