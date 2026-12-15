---
title: Getting started
summary: What this IDE does and how the screen is laid out
section: start
order: 10
updated: 2026-12-15
aliases: [overview]
---

This IDE reads the shader sources of the Unity 6 URP and Core packages in the browser, with nothing to install. Hover an identifier to see where it is defined, and press `F12` to follow a definition into another file. Turn keywords (`#pragma multi_compile`) on and off, and the `#if` blocks that do not compile with them fade out. To try changes yourself, create files in **Workspaces** or copy a package file there.

## Screen layout

[![IDE screen layout](/images/ide-help/layout.webp)](/images/ide-help/layout.webp)

1. **Top menu**: Shaders (read code), Workspaces (edit your own files), Index (symbol search), Graph (include relations), Documents (these docs), Files (every source file). The language picker is at the far right.
2. **Panel buttons** (top of the left rail): **Files** (the file tree by package, with search; see [Finding files](?doc=files-and-search)) and **Outline** (the functions, structs and macros of the current file).
3. **Tool buttons** (below the divider): the **Analyzer** (host shader, pass, keywords) and the **Settings**.
4. **Side panel**: where the chosen panel or tool opens. One shows at a time, and the Files panel is open at first. Click the active button again to collapse it.
5. **Editor toolbar**: back and forward, view/edit mode, export, copy link and copy embed.
6. **Editor**: where you read code. Hover, go to definition and completion work here.
7. **Zoom**: at the right of the status bar under the editor. `−` and `+` step the zoom; click the number to go back to the default.

Drag the right edge of the side panel to resize it (double-click for the default width).

A strip under the IDE names the current page. Click **Show intro** on it for a short introduction and links to the other pages and the source pages.

## Your first five minutes

1. On the **Getting Started** tab, open a file from one of the topic cards (surface shaders, lighting and BRDF, shadows…). For other files, press `/` to jump to the file search.
2. Hover a function name to see its signature and where it is defined. Press `F12` (or `Ctrl`+click) to go there, and `Alt+←` to come back. Clicking the location in the hover goes there too.
3. With an `.hlsl` file open, open the **Analyzer** (a magnifier) on the left rail. The shader and pass that include the file are picked for you, and changing the preset changes which blocks fade out.
4. To share your current position, click **Copy link** in the toolbar. The file and line go into the address.

## What is saved

- Open tabs, cursor positions, panel states and analyzer settings are saved in this browser and come back the next time you open the IDE.
- Workspaces files are kept in browser storage too. Clearing site data removes them, so export important work as a ZIP.
- A file and line in the address (`?file=…&line=…`) or a shared link takes priority over the saved state.

## Phones and narrow screens

[![Phone layout](/images/ide-help/mobile.webp)](/images/ide-help/mobile.webp)

At 980px wide or less, the code area gets as much room as possible.

- The left rail's buttons (Files, Outline, Analyzer, Settings) move to the left end of the editor toolbar. Each opens its view as a drawer over the editor; tap outside it, or pick a file or symbol, to close it.
- The minimap is hidden.
- With many tabs open, swipe the tab strip sideways. The count button at its right end opens a list of the open tabs, where you can switch to or close one.
- At phone width (640px or less) the top menu shrinks to one button with the current page's name. Tap it for the other pages.
- The zoom buttons float at the bottom right of the editor. Narrow screens start at 50%, go down to 25%, and keep their zoom apart from wide screens.
- On the code, drag a finger to scroll; the keyboard stays closed. Tap without moving to place the cursor and type. Pinch with two fingers to zoom. Hold a finger still on a name to show its hover; tap the location in it to go to the definition.
