---
title: Finding files
summary: Files panel search and filters, the Files tab, and a page for every file
section: reading
order: 10
updated: 2026-12-10
---

## Files panel

The Files panel on the left is a tree by package: **URP**, **URP Config**, **Core** and **Built-in** (legacy `.cginc`), in that order. The number next to a folder is how many files it holds. Click a file to open it in an editor tab. From the keyboard, `↑`/`↓` move between rows, `→` opens a folder, `←` closes it or goes to its parent, and `Ctrl(Cmd)+Shift+C` copies the relative path.

## Search and filters

[![File search and filters](/images/ide-help/files-filter.webp)](/images/ide-help/files-filter.webp)

- Type part of a file name or path in the search box and the tree turns into a result list. Search ignores case, and the matching part is highlighted.
- The filter button at the right of the search box narrows the search by **package** and **file type** (`.shader`, `.hlsl`, `.cginc`, `.compute`). The button shows how many filters are on.
- Press `/` or `Ctrl(Cmd)+P` anywhere in the editor to jump to the search box.

## Tabs and the context menu

- Drag tabs to reorder them. `Ctrl(Cmd)+W` closes the current tab.
- Right-click a tab or a file in the list for:
  - **Open**: opens the file in an editor tab (in the file list).
  - **Show in Graph**: opens the Graph page with this file as its root.
  - **Copy Relative Path**: copies the file label, such as `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl`.
  - **Export File**: downloads the file.
  - **Localize To Workspace**: copies a read-only package file into Workspaces so you can change it. See [Workspaces](?doc=workspaces).
  - **Close Current Tab**, **Close All Tabs**.
- Right-clicking a folder offers **Copy Relative Path**, **Collapse All** and **Expand All** (everything below that folder).

## Files tab

**Files**, at the right end of the top menu, is a page that lists every source file by folder. Use it to skim the list without the IDE.

## A page for every file

Every package file has its own address. `Lighting.hlsl`, for example, is `/urp/ShaderLibrary/Lighting.hlsl/`. Opening it starts the IDE with that file open, and expanding the **Full source** strip at the bottom shows the whole source as plain text. Search engines find the sources through these addresses. The address is the same in every language: the IDE around the file is in English at first, and afterwards in the language you last used the IDE in.
