---
title: Troubleshooting
summary: Common problems and how to fix them
section: reference
order: 20
updated: 2026-12-10
---

## "A newer version of the site was deployed"

The open tab is still using the source index of the previous version. Reload the page to open it again with the new index. Your open tabs and positions mostly come back.

## The source index or symbols fail to load

A network problem kept the index files from loading. Click **Retry** in the notice, and if that does not help, **Reload**. Also check that a company network or a browser extension is not blocking files under `/generated/`.

## Go to definition (`F12`) does nothing or goes somewhere odd

- The browser may take `F12` for its developer tools. Use `Ctrl(Cmd)+Enter` or `Ctrl(Cmd)`+click.
- Check that the cursor is not inside a comment or a string.
- A name inside a dimmed (not compiled) `#if` block may lead to the definition on another branch. Change the keywords in the [analyzer](?doc=analyzer-keywords) so that block is on.
- Right after a file opens, results may be incomplete until analysis finishes. The toolbar shows what is loading and how much (for example `16/33 · 48%`). Try again once it is gone.

## Too much code is dimmed

The current keywords do not compile those blocks.

- For an `.hlsl` file, check that the analyzer picked the right **Host .shader** and **Pass**.
- Pick another preset, or turn on individual keywords.
- If you do not want dimming at all, turn off **Dim inactive code** in [Settings](?doc=display-settings).

## The analyzer or display settings are missing

Open them with the buttons below the divider on the left rail. They exist on the code pages (Shaders, Workspaces) only, not on Index, Graph or Documents. At 980px wide or less the buttons move to the left end of the editor toolbar and open as a drawer over the editor.

## I cannot edit

- Package files on the Shaders page are read-only. Right-click → **Localize To Workspace** to copy one and change the copy.
- In Workspaces, check that the toolbar mode is **Edit**.

## A shared link does not open the same view

Chat apps and mail often cut long addresses. Check that the whole address arrived, and send a big workspace as a ZIP.

## I want to start over

In [Settings](?doc=display-settings), pick **Reset all** (settings only; each group also has its own button), **Clear history** (recent history only) or **Reset data** (Workspaces files too; cannot be undone).
