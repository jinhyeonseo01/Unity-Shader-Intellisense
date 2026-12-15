---
title: Fehlerbehebung
summary: Häufige Probleme und wie Sie sie lösen
section: reference
order: 20
updated: 2026-12-10
---

## „Eine neuere Version der Website wurde veröffentlicht“

Der offene Tab verwendet noch den Quellindex der vorherigen Version. Laden Sie die Seite neu, um sie mit dem neuen Index zu öffnen. Ihre offenen Tabs und Positionen kommen größtenteils zurück.

## Quellindex oder Symbole laden nicht

Ein Netzwerkproblem hat das Laden der Indexdateien verhindert. Klicken Sie im Hinweis auf **Erneut versuchen** und, falls das nicht hilft, auf **Neu laden**. Prüfen Sie außerdem, ob ein Firmennetz oder eine Browsererweiterung Dateien unter `/generated/` blockiert.

## Gehe zu Definition (`F12`) tut nichts oder springt an eine seltsame Stelle

- Der Browser verwendet `F12` womöglich für seine Entwicklertools. Nutzen Sie `Ctrl(Cmd)+Enter` oder `Ctrl(Cmd)`+Klick.
- Prüfen Sie, ob der Cursor nicht in einem Kommentar oder einem String steht.
- Ein Name in einem abgeblendeten (nicht kompilierten) `#if`-Block kann zur Definition in einem anderen Zweig führen. Ändern Sie die Schlüsselwörter im [Analyzer](?doc=analyzer-keywords), damit dieser Block eingeschaltet ist.
- Direkt nach dem Öffnen einer Datei können die Ergebnisse unvollständig sein, bis die Analyse fertig ist. Die Werkzeugleiste zeigt, was gerade geladen wird und wie weit (zum Beispiel `16/33 · 48%`). Versuchen Sie es erneut, sobald die Anzeige verschwunden ist.

## Zu viel Code ist abgeblendet

Die aktuellen Schlüsselwörter kompilieren diese Blöcke nicht.

- Prüfen Sie bei einer `.hlsl`-Datei, ob der Analyzer den richtigen **Host-.shader** und **Pass** gewählt hat.
- Wählen Sie eine andere Voreinstellung oder schalten Sie einzelne Schlüsselwörter ein.
- Wenn Sie gar kein Abblenden möchten, schalten Sie **Inaktiven Code abblenden** in den [Einstellungen](?doc=display-settings) aus.

## Analyzer oder Einstellungen fehlen

Öffnen Sie sie mit den Schaltflächen unter der Trennlinie in der linken Leiste. Es gibt sie nur auf den Code-Seiten (Shaders, Arbeitsbereiche), nicht in Index, Graph oder Dokumente. Bei 980px Breite oder weniger wandern die Schaltflächen an das linke Ende der Editor-Werkzeugleiste und öffnen sich als Schublade über dem Editor.

## Ich kann nicht bearbeiten

- Paketdateien auf der Seite „Shaders“ sind schreibgeschützt. Rechtsklick → **In Arbeitsbereich kopieren**, um eine Kopie anzulegen und diese zu ändern.
- Prüfen Sie in den Arbeitsbereichen, ob der Modus in der Werkzeugleiste auf **Bearbeiten** steht.

## Ein geteilter Link öffnet nicht dieselbe Ansicht

Chat-Apps und E-Mail schneiden lange Adressen oft ab. Prüfen Sie, ob die ganze Adresse angekommen ist, und schicken Sie einen großen Arbeitsbereich als ZIP.

## Ich möchte von vorn anfangen

Wählen Sie in den [Einstellungen](?doc=display-settings) **Alles zurücksetzen** (nur Einstellungen; jede Gruppe hat auch eine eigene Schaltfläche), **Verlauf löschen** (nur der Verlauf) oder **Daten zurücksetzen** (auch die Dateien der Arbeitsbereiche; nicht rückgängig zu machen).
