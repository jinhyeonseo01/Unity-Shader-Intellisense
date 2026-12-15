---
title: Erste Schritte
summary: Was diese IDE kann und wie der Bildschirm aufgebaut ist
section: start
order: 10
updated: 2026-12-15
aliases: [overview]
---

Diese IDE liest die Shader-Quellen der Unity-6-Pakete URP und Core im Browser, ohne Installation. Bewegen Sie den Mauszeiger über einen Bezeichner, um zu sehen, wo er definiert ist, und drücken Sie `F12`, um einer Definition in eine andere Datei zu folgen. Schalten Sie Schlüsselwörter (`#pragma multi_compile`) ein und aus, und die `#if`-Blöcke, die damit nicht kompiliert werden, werden abgeblendet. Um selbst Änderungen auszuprobieren, legen Sie Dateien in den **Arbeitsbereichen** an oder kopieren Sie eine Paketdatei dorthin.

## Aufbau des Bildschirms

[![Aufbau des IDE-Bildschirms](/images/ide-help/layout.webp)](/images/ide-help/layout.webp)

1. **Hauptmenü**: Shaders (Code lesen), Arbeitsbereiche (eigene Dateien bearbeiten), Index (Symbolsuche), Graph (Include-Beziehungen), Dokumente (diese Hilfe), Dateien (alle Quelldateien). Die Sprachauswahl steht ganz rechts.
2. **Panel-Schaltflächen** (oben in der linken Leiste): **Dateien** (der Dateibaum nach Paketen, mit Suche; siehe [Dateien finden](?doc=files-and-search)) und **Gliederung** (die Funktionen, Structs und Makros der aktuellen Datei).
3. **Werkzeug-Schaltflächen** (unter der Trennlinie): der **Analyzer** (Host-Shader, Pass, Schlüsselwörter) und die **Einstellungen**.
4. **Seitenpanel**: Hier öffnet sich das gewählte Panel oder Werkzeug. Es ist immer nur eines zu sehen, anfangs das Dateien-Panel. Klicken Sie erneut auf die aktive Schaltfläche, um es einzuklappen.
5. **Editor-Werkzeugleiste**: zurück und vor, Ansichts-/Bearbeitungsmodus, Exportieren, Link kopieren und Einbettung kopieren.
6. **Editor**: Hier lesen Sie den Code. Hover, Gehe zu Definition und Vervollständigung funktionieren hier.
7. **Zoom**: rechts in der Statusleiste unter dem Editor. `−` und `+` ändern den Zoom stufenweise; ein Klick auf die Zahl stellt den Standardwert wieder her.

Ziehen Sie den rechten Rand des Seitenpanels, um seine Breite zu ändern (Doppelklick für die Standardbreite).

Ein Streifen unter der IDE nennt die aktuelle Seite. Klicken Sie darin auf **Einführung anzeigen**, um eine kurze Einführung und Links zu den anderen Seiten und den Quellseiten zu öffnen.

## Ihre ersten fünf Minuten

1. Öffnen Sie auf dem Tab **Erste Schritte** eine Datei über eine der Themenkarten (Surface-Shader, Beleuchtung und BRDF, Schatten…). Für andere Dateien drücken Sie `/`, um zur Dateisuche zu springen.
2. Bewegen Sie den Mauszeiger über einen Funktionsnamen, um seine Signatur und den Ort der Definition zu sehen. Drücken Sie `F12` (oder `Ctrl`+Klick), um dorthin zu gehen, und `Alt+←`, um zurückzukehren. Ein Klick auf den Ort im Hover führt ebenfalls dorthin.
3. Öffnen Sie bei geöffneter `.hlsl`-Datei den **Analyzer** (eine Lupe) in der linken Leiste. Shader und Pass, die die Datei einbinden, werden automatisch gewählt, und ein Wechsel der Voreinstellung ändert, welche Blöcke abgeblendet werden.
4. Um Ihre aktuelle Position zu teilen, klicken Sie in der Werkzeugleiste auf **Link kopieren**. Datei und Zeile landen in der Adresse.

## Was gespeichert wird

- Geöffnete Tabs, Cursorpositionen, Panel-Zustände und Analyzer-Einstellungen werden in diesem Browser gespeichert und beim nächsten Öffnen der IDE wiederhergestellt.
- Die Dateien der Arbeitsbereiche liegen ebenfalls im Browser-Speicher. Das Löschen der Websitedaten entfernt sie, exportieren Sie wichtige Arbeit daher als ZIP.
- Eine Datei und Zeile in der Adresse (`?file=…&line=…`) oder ein geteilter Link haben Vorrang vor dem gespeicherten Zustand.

## Smartphones und schmale Bildschirme

[![Layout auf dem Smartphone](/images/ide-help/mobile.webp)](/images/ide-help/mobile.webp)

Bei 980px Breite oder weniger bekommt der Codebereich so viel Platz wie möglich.

- Die Schaltflächen der linken Leiste (Dateien, Gliederung, Analyzer, Einstellungen) wandern an das linke Ende der Editor-Werkzeugleiste. Jede öffnet ihre Ansicht als Schublade über dem Editor; tippen Sie außerhalb davon oder wählen Sie eine Datei oder ein Symbol, um sie zu schließen.
- Die Minimap wird ausgeblendet.
- Bei vielen offenen Tabs wischen Sie die Tableiste seitwärts. Die Zähler-Schaltfläche an ihrem rechten Ende öffnet eine Liste der offenen Tabs, in der Sie zu einem wechseln oder ihn schließen können.
- Bei Smartphone-Breite (640px oder weniger) schrumpft das Hauptmenü auf eine Schaltfläche mit dem Namen der aktuellen Seite. Tippen Sie darauf, um zu den anderen Seiten zu gelangen.
- Die Zoom-Schaltflächen schweben unten rechts im Editor. Schmale Bildschirme starten bei 50 %, gehen bis 25 % herunter und merken sich ihren Zoom getrennt von breiten.
- Auf dem Code scrollt ein Wischen mit dem Finger; die Tastatur bleibt zu. Ein Tippen ohne Bewegung setzt den Cursor und öffnet die Eingabe. Mit zwei Fingern zoomen Sie per Pinch. Halten Sie einen Finger ruhig auf einem Namen, um seinen Hover zu zeigen; tippen Sie auf den Ort darin, um zur Definition zu gehen.
