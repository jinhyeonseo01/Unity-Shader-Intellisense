---
title: Code lesen und zu Definitionen springen
summary: Hover, Gehe zu Definition, Gliederung sowie Link, Einbettung und Export
section: reading
order: 20
updated: 2026-12-20
aliases: [intellisense-basics]
---

Dateien auf der Seite „Shaders“ sind schreibgeschützt, doch alles, was Sie zum Lesen brauchen, funktioniert. Jedes Symbol der Pakete ist vorab indiziert, daher werden Definitionen in anderen Dateien und anderen Paketen sofort gefunden.

## Hover

[![Signatur und Definitionsort beim Hover](/images/ide-help/editor-hover.webp)](/images/ide-help/editor-hover.webp)

Bewegen Sie den Mauszeiger über eine Funktion, ein Struct, ein Makro oder eine Variable, um die Signatur (bzw. den Makrorumpf), die Art sowie Datei und Zeile der Definition zu sehen.

Unter der Signatur steht bei häufig verwendeten Funktionen, Structs, Makros und Variablen von Unity eine kurze Beschreibung auf Englisch. Ein Kommentar direkt über der Deklaration erscheint ebenfalls, unter der Beschreibung als Zitat. In Arbeitsbereichen nennt eine überladene Funktion die Zahl ihrer Überladungen; `+` unten im Hover listet alle auf, `−` klappt sie wieder ein. In Arbeitsbereichen zeigt ein Makro, das ein `#if` prüft, das mit den aktuellen Schlüsselwörtern aber nicht definiert ist, sein `#define` und die Bedingungen darum. Ebenso zeigt eine HLSL-Funktion wie `dot` oder `atan2` ihre Signatur mit den Typen des Aufrufs, was sie tut und einen Link zur Referenz von Microsoft.

Ein Name in einem `#define`-Rumpf wird dort aufgelöst, wo das Makro expandiert wird. Expandiert der aktuelle Shader das Makro nie, ist der Name trotzdem verknüpft: mit der Deklaration, die er am Ende des kompilierten Codes hat, und der Hover sagt, dass das Makro nicht expandiert wird. „Gehe zu Definition“ springt dorthin, wo der Name geschrieben steht: Ein Parameter, der im Rumpf eines Makros verwendet wird, führt zu seiner Deklaration in diesem Rumpf, und ein Name, den ein Makro schreibt, führt zum Text des Makros, nicht zur Zeile, die es expandiert.

## Parameterhinweise

Während Sie in einem Arbeitsbereich einen Aufruf tippen, zeigt ein Feld über dem Cursor die Parameter, den gerade getippten hervorgehoben, dazu dieselbe Beschreibung wie der Hover und den Kommentar über der Deklaration. Das gilt für eigene Funktionen, Makros mit Parametern (`SAMPLE_TEXTURE2D`: alle Definitionen in den eingebundenen Dateien, beginnend mit der wirksamen) sowie HLSL-Intrinsics und Texturmethoden (`lerp`, `tex.Sample`). Bei mehreren Überladungen blättern `↑` / `↓` durch sie; das Feld beginnt mit der, die zu den bisher getippten Argumenten passt. Es öffnet sich bei `(` und `,`, und `Ctrl(Cmd)+Shift+Space` öffnet es erneut. (`Alt+↑` / `Alt+↓` verschieben wie überall im Editor die Zeile.)

## Gehe zu Definition

- `F12`, `Ctrl(Cmd)`+Klick, `Ctrl(Cmd)+Enter`: zur Definition des Symbols am Cursor springen. Eine Definition in einer anderen Datei öffnet sich in einem neuen Tab.
- `Alt+←` / `Alt+→`: zurück an die Stelle vor dem Sprung und wieder vor. Wie die Pfeil-Schaltflächen in der Werkzeugleiste.

> Wenn der Browser `F12` für seine Entwicklertools verwendet, nutzen Sie `Ctrl(Cmd)+Enter` oder `Ctrl(Cmd)`+Klick.

## Gliederung

Öffnen Sie sie mit der Schaltfläche **Gliederung** in der linken Leiste (auf schmalen Bildschirmen am linken Ende der Editor-Werkzeugleiste). Sie listet die Makros, Structs und Funktionen der aktuellen Datei mit Zeilennummern auf, und das Feld darüber filtert sie nach Namen. Klicken Sie auf einen Eintrag, um zu seiner Zeile zu springen.

## Weitere Editorfunktionen

- `Ctrl(Cmd)+F` Suchen, `Ctrl(Cmd)+G` Gehe zu Zeile, `F1` Befehlsliste.
- In Arbeitsbereichen öffnet `Ctrl(Cmd)+Space` Vorschläge für HLSL-Semantiken, Include-Pfade, Pragma-Argumente und ShaderLab-Werte und -Tags. In einer Leerzeile eines unterstützten Blocks erscheinen auch Codevorlagen.
  Wenn Sie in ShaderLab `[` in einem Argument eingeben, das einen Eigenschaftsverweis erlaubt, erscheinen Vorschläge aus dem `Properties`-Block der aktuellen Datei.
- Zoom: `−` / `100%` / `+` rechts in der Statusleiste unter dem Editor, oder `Ctrl(Cmd)`+Mausrad, `Ctrl(Cmd)+=`, `-`, `0`. Der Zoom bewegt sich in festen Stufen von 50 % bis 200 % (auf schmalen Bildschirmen ab 25 %); die Zahl und `Ctrl(Cmd)+0` stellen den Standard wieder her (100 % auf breiten, 50 % auf schmalen Bildschirmen).
- `#if`-Blöcke, die mit den aktuellen Schlüsselwörtern nicht kompiliert werden, sind abgeblendet. Die Schlüsselwörter wählen Sie unter [Analyzer und Schlüsselwörter](?doc=analyzer-keywords).

## Link kopieren, Einbettung kopieren, Exportieren

Die drei Symbole in der Mitte der Werkzeugleiste.

- **Link kopieren**: kopiert eine Adresse mit der aktuellen Datei und der Cursorzeile. Wer sie öffnet, landet an derselben Stelle.
- **Einbettung kopieren**: kopiert `<iframe>`-Code für eine andere Seite. Er zeigt nur den Codebereich, schreibgeschützt. Wenn Sie vorher mehrere Zeilen markieren, zeigt die Einbettung nur diese Zeilen, und ihre Höhe passt sich an.
- **Exportieren** (`Ctrl(Cmd)+Shift+S`): lädt die aktuelle Datei herunter (in den Dokumenten das aktuelle Dokument als `.md`). Den ganzen Arbeitsbereich als ZIP finden Sie im Menü **⋯** des Arbeitsbereich-Explorers.
