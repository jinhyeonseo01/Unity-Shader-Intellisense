---
title: Reading code and going to definitions
summary: Hover, go to definition, outline, and link, embed and export
section: reading
order: 20
updated: 2026-12-20
aliases: [intellisense-basics]
---

Files on the Shaders page are read-only, but everything you need to read them works. Every symbol in the packages is indexed ahead of time, so definitions in other files and other packages are found right away.

## Hover

[![Signature and definition location on hover](/images/ide-help/editor-hover.webp)](/images/ide-help/editor-hover.webp)

Hover a function, struct, macro or variable to see its signature (or the macro body), its kind, and the file and line where it is defined.

Under the signature, Unity's functions, structs, macros and variables that are often used have a short description. A comment written right above the declaration is shown too, below the description as a quote. In Workspaces, a function with overloads says how many there are; the `+` at the bottom of the hover lists them all and `−` folds the list again. In Workspaces, a macro that an `#if` tests but that nothing defines under the current keywords shows the `#define` and the conditions around it. There too, an HLSL function such as `dot` or `atan2` shows its signature with the types of the call, what it does and a link to Microsoft's reference.

A name inside a `#define` body is resolved where the macro is expanded. If the current shader never expands that macro, the name is still linked: to the declaration it has at the end of the compiled code, and the hover says the macro is not expanded. Go to definition lands where the name is written: a parameter used in a macro's body goes to its declaration in that body, and a name a macro writes goes to the macro's text, not to the line that expands it.

## Parameter hints

While you type a call in Workspaces, a box above the cursor shows the parameters, the one you are typing highlighted, with the same description as the hover and the comment above the declaration. It covers your functions, function-like macros (`SAMPLE_TEXTURE2D`: every definition in the included files, starting at the one in effect) and HLSL intrinsics and texture methods (`lerp`, `tex.Sample`). With several overloads, `↑` / `↓` go through them; the box starts at the one that fits the arguments typed so far. It opens on `(` and `,`, and `Ctrl(Cmd)+Shift+Space` opens it again. (`Alt+↑` / `Alt+↓` move the line, as in the rest of the editor.)

## Go to definition

- `F12`, `Ctrl(Cmd)`+click, `Ctrl(Cmd)+Enter`: go to the definition of the symbol at the cursor. A definition in another file opens in a new tab.
- `Alt+←` / `Alt+→`: go back to where you were before the jump, and forward again. Same as the arrow buttons in the toolbar.

> If the browser takes `F12` for its developer tools, use `Ctrl(Cmd)+Enter` or `Ctrl(Cmd)`+click.

## Outline

Open it with the **Outline** button on the left rail (on narrow screens, at the left end of the editor toolbar). It lists the macros, structs and functions of the current file with their line numbers, and the box above filters them by name. Click an entry to jump to its line.

## More editor features

- `Ctrl(Cmd)+F` find, `Ctrl(Cmd)+G` go to line, `F1` command list.
- In Workspaces, `Ctrl(Cmd)+Space` opens suggestions for HLSL semantics, include paths, pragma arguments and ShaderLab values and tags. Snippets also appear on blank lines in supported blocks.
  In ShaderLab, type `[` in an argument that accepts a property reference to see names from the current file’s `Properties` block.
- Zoom: `−` / `100%` / `+` at the right of the status bar under the editor, or `Ctrl(Cmd)`+wheel, `Ctrl(Cmd)+=`, `-`, `0`. The zoom moves through fixed steps from 50% to 200% (from 25% on narrow screens); the number and `Ctrl(Cmd)+0` go back to the default (100% on wide screens, 50% on narrow ones).
- `#if` blocks that do not compile with the current keywords are faded. Choose the keywords in [Analyzer and keywords](?doc=analyzer-keywords).

## Copy link, copy embed, export

The three icons in the middle of the toolbar.

- **Copy link**: copies an address with the current file and cursor line. Whoever opens it starts at the same place.
- **Copy embed**: copies `<iframe>` code to put on another page. It shows only the code area, read-only. If you select several lines first, the embed shows just those lines and its height fits them.
- **Export** (`Ctrl(Cmd)+Shift+S`): downloads the current file (in Documents, the current document as `.md`). The whole workspace as a ZIP is in the Workspaces explorer's **⋯** menu.
