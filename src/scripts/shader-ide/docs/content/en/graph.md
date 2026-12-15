---
title: Graph — include relations
summary: See the include relations around one file, column by column
section: reading
order: 40
updated: 2026-12-15
---

**Graph** puts one file (the focus) in the middle and shows its `#include` relations: the files it includes on the right, the files that include it on the left. Use it to see which headers a shader pulls in, who uses a header, and why a file comes in.

[![The neighbors view centered on Lit.shader](/images/ide-help/graph.webp)](/images/ide-help/graph.webp)

## Choosing the focus

- Click a file in the Files panel on the left to make it the focus. Workspace files are under `Assets` at the top.
- Double-click a file in the graph, or select it and press `Enter`, to make it the new focus. Files that stay slide to their new place.
- `‹` `›` at the left of the toolbar (or `Alt+←` `Alt+→`) go back and forth through the files you focused. Next to them is the focus file's path.

## Neighbors view

- Each column is one step. The first column on the right is what the focus includes directly (in source line order; the number on the right is the include line), the first on the left is what includes it directly. At first three steps show on the includes side and two on the includers side.
- `← Included by 2` and `Includes 3 →` in the toolbar change the number of steps with `−` `+` (0–6).
- A badge such as `+3` next to a file counts includes not shown yet. Click it (or press `Space`) to open that file's next column; `−` closes it again.
- A column with more than 20 files is grouped by folder. Click a folder to list 12 files and "N more". **Folders** in the toolbar turns grouping on and off; it is off at first.
- **Redundant**: also draws, dashed, direct includes that another include also brings in. Turn it off to keep only the lines no other include covers.
- On the includes side, an include line that meets a file already brought in (empty under its include guard) is faint, and so is its line number in the first column. Its tooltip says where the file came in first.
- When the focus is a `.shader`, the toolbar gets a Pass list. Each Pass is preprocessed on its own; pick one to see only its includes. Passes are listed by name with their LightMode tag, for example `ForwardLit (UniversalForward)`.

## Whole structure view

- **Whole structure** in the toolbar lays out every file the focus reaches, in layers. `Included by | Includes` picks the side, `→` `↓` left to right or top to bottom.
- Redundant lines take no part in the layout: they are drawn over it, so **Redundant** shows them all without moving a file. Even with it off, the redundant includes of the focus and of the selected file are drawn, the focus's with their include line (`:7`).
- Folder grouping is off at first. With **Folders** on, files of one folder sit in a box. Above 150 files the folders start closed; click a folder to open it. The band on a row's left edge is its package (URP, Core, Built-in, workspace).
- **Paths**: right-click a file and choose **Show paths to this file** to keep only the include paths between the focus and that file lit — the answer to "why does this file come in?". **Clear paths** in the bottom bar or `Esc` ends it. The path the preprocessor actually takes first is drawn thicker.

## Selection and menu

- Click a file to keep it, its lines and the files they reach bright, and dim the rest. Click empty space or press `Esc` to clear.
- Click the graph, then move between files with the arrow keys.
- Right-click menu: center on this file, show paths to it, open in Shaders (workspace files: Workspaces), copy the path.
- Workspace files (`Assets/…`) have a green band on the left; their include lines follow the same rules as the editor's analysis.

## Include hierarchy

- On the Graph page the left rail gets an **Includes** view: the focus file unfolded in the order the preprocessor reads it (include guards assumed).
- A file that came in earlier is greyed; its tooltip says where it came in first. A `.shader` has one branch per Pass.
- The buttons at the top switch between the `Includes` and `Included by` trees. Click a row to select the same file in the graph, double-click to focus it. The number on the right opens that include line in the editor.

## Moving around

- Drag empty space to pan; zoom with the wheel, the trackpad or two fingers. Double-click empty space to fit everything.
- Right of the toolbar: `−` `+` zoom, the percentage resets to 100%, fit, center the focus.
- The bottom bar says what you see: the focus's includes (how many are needed directly), its includers, the files shown, the selected file.
