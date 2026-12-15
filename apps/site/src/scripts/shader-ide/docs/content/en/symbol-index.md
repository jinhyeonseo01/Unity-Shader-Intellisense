---
title: Index — symbol search
summary: Find functions, macros and structs across the packages by name
section: reading
order: 30
updated: 2026-12-01
---

When you do not know which file a symbol lives in, **Index** is the fastest way to find it. It searches about 12,000 symbols from the URP, Core and Built-in packages.

[![Index search results](/images/ide-help/index.webp)](/images/ide-help/index.webp)

## Searching

1. Open **Index** from the top menu. On this page, `/` jumps to the Index search box.
2. Type part of a name. Search ignores case.
3. Narrow it down if needed:
   - The list on the right: one of **Function**, **Macro**, **Variable**, **Struct**, **Constant buffer**, **Field**.
   - The chips below: package (URP, URP Config, Core, Built-in) and file type.
4. Each result row shows the kind, name, signature, and file and line. Click a row to open that place on the Shaders page.

The summary line above the results (`8 / 12658 symbols · kind filter: all`) tells you how many matched. Long result lists keep rendering as you scroll.

## Symbol pages

Key symbols have their own page. When a result row shows a **Symbol page** link, that page gives the symbol's definition location and a description in one place.
