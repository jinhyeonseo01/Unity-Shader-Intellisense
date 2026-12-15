---
title: Graph — Include-Beziehungen
summary: Die Include-Beziehungen um eine Datei Spalte für Spalte sehen
section: reading
order: 40
updated: 2026-12-15
---

**Graph** stellt eine Datei (den Fokus) in die Mitte und zeigt ihre `#include`-Beziehungen: rechts die Dateien, die sie einbindet, links die Dateien, die sie einbinden. So sehen Sie, welche Header ein Shader mitbringt, wer einen Header nutzt und warum eine Datei hineinkommt.

[![Die Umgebung von Lit.shader](/images/ide-help/graph.webp)](/images/ide-help/graph.webp)

## Den Fokus wählen

- Ein Klick auf eine Datei im Dateibereich links macht sie zum Fokus. Workspace-Dateien stehen oben unter `Assets`.
- Doppelklicken Sie im Graph auf eine Datei oder wählen Sie sie und drücken `Enter`: Sie wird der neue Fokus. Dateien, die bleiben, gleiten an ihren neuen Platz.
- `‹` `›` links in der Werkzeugleiste (oder `Alt+←` `Alt+→`) gehen durch die bisherigen Fokusdateien. Daneben steht der Pfad der Fokusdatei.

## Umgebung

- Jede Spalte ist ein Schritt. Die erste Spalte rechts ist, was der Fokus direkt einbindet (in Zeilenreihenfolge; die Zahl rechts ist die Include-Zeile), die erste links, was ihn direkt einbindet. Zu Beginn sind auf der Include-Seite drei Schritte sichtbar, auf der Seite der Einbindenden zwei.
- `← Eingebunden von 2` und `Bindet ein 3 →` in der Werkzeugleiste ändern die Schrittzahl mit `−` `+` (0–6).
- Ein Abzeichen wie `+3` neben einer Datei zählt noch nicht gezeigte Includes. Ein Klick darauf (oder `Space`) öffnet die nächste Spalte dieser Datei; `−` schließt sie wieder.
- Eine Spalte mit mehr als 20 Dateien wird nach Ordnern gruppiert. Ein Klick auf einen Ordner zeigt 12 Dateien und „N weitere“. **Ordner** in der Werkzeugleiste schaltet die Gruppierung; anfangs ist sie aus.
- **Redundant**: zeichnet auch, gestrichelt, direkte Includes, die ein anderes Include ebenfalls mitbringt. Ausgeschaltet bleiben nur die Linien, die kein anderes Include abdeckt.
- Auf der Include-Seite ist eine Include-Zeile blass, die auf eine schon eingebundene Datei trifft (unter ihrem Include-Guard leer), ebenso ihre Zeilennummer in der ersten Spalte. Ihr Tooltip nennt, wo die Datei zuerst hereinkam.
- Ist der Fokus eine `.shader`, erscheint eine Pass-Auswahl. Jeder Pass wird für sich vorverarbeitet; wählen Sie einen, um nur seine Includes zu sehen. Passes erscheinen mit Namen und LightMode-Tag, zum Beispiel `ForwardLit (UniversalForward)`.

## Gesamtstruktur

- **Gesamtstruktur** in der Werkzeugleiste legt alle Dateien, die der Fokus erreicht, in Schichten aus. `Eingebunden von | Bindet ein` wählt die Seite, `→` `↓` von links nach rechts oder von oben nach unten.
- Redundante Linien nehmen nicht am Layout teil, sie werden darüber gezeichnet: **Redundant** zeigt sie alle, ohne eine Datei zu bewegen. Auch ausgeschaltet werden die redundanten Includes des Fokus und der ausgewählten Datei gezeichnet, die des Fokus mit ihrer Include-Zeile (`:7`).
- Die Ordnergruppierung ist zu Beginn aus. Mit **Ordner** stehen die Dateien eines Ordners in einem Kasten. Über 150 Dateien starten die Ordner geschlossen; ein Klick öffnet einen. Der Streifen links an einer Zeile ist ihr Paket (URP, Core, Built-in, Workspace).
- **Pfade**: Rechtsklick auf eine Datei und **Pfade zu dieser Datei zeigen** lässt nur die Include-Pfade zwischen Fokus und dieser Datei hell – die Antwort auf „warum kommt diese Datei hinein?“. **Pfade löschen** unten oder `Esc` beendet das. Der Pfad, den der Präprozessor tatsächlich zuerst nimmt, ist dicker gezeichnet.

## Auswahl und Menü

- Ein Klick auf eine Datei lässt sie, ihre Linien und die erreichten Dateien hell und blendet den Rest ab. Ein Klick ins Leere oder `Esc` hebt das auf.
- Klicken Sie in den Graph und wechseln Sie mit den Pfeiltasten zwischen Dateien.
- Kontextmenü: diese Datei zentrieren, Pfade zu ihr zeigen, in Shaders öffnen (Workspace-Dateien: Workspaces), Pfad kopieren.
- Workspace-Dateien (`Assets/…`) haben links einen grünen Streifen; ihre Include-Linien folgen denselben Regeln wie die Analyse im Editor.

## Include-Hierarchie

- Auf der Graph-Seite bekommt die linke Leiste die Ansicht **Includes**: die Fokusdatei in der Reihenfolge aufgeklappt, in der der Präprozessor sie liest (Include-Guards angenommen).
- Eine schon früher eingebundene Datei ist grau; ihr Tooltip nennt, wo sie zuerst hineinkam. Eine `.shader` hat einen Zweig je Pass.
- Die Schaltflächen oben wechseln zwischen den Bäumen `Bindet ein` und `Eingebunden von`. Ein Klick auf eine Zeile wählt dieselbe Datei im Graph, ein Doppelklick macht sie zum Fokus. Die Zahl rechts öffnet die Include-Zeile im Editor.

## Bewegen

- Ziehen Sie leere Fläche zum Verschieben; zoomen Sie mit Mausrad, Trackpad oder zwei Fingern. Ein Doppelklick ins Leere zeigt alles.
- Rechts in der Werkzeugleiste: `−` `+` zoomen, die Prozentzahl setzt auf 100 %, alles zeigen, Fokus zentrieren.
- Die Leiste unten sagt, was Sie sehen: die Includes des Fokus (wie viele direkt nötig sind), seine Einbinder, die gezeigten Dateien, die gewählte Datei.
