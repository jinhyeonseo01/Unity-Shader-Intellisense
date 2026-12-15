---
title: Einstellungen und Zurücksetzen
summary: Abblenden inaktiven Codes, Zeilenumbruch, Code-Zoom, Verlauf, Zurücksetzen und Debug
section: analysis
order: 20
updated: 2026-12-10
aliases: [intellisense-general-tab, intellisense-cache-and-reset]
---

Öffnen Sie sie mit der Schaltfläche **Einstellungen** (Schieberegler) in der linken Leiste. Sie hat vier Teile: Editor, Verlauf und Daten, Einstellungen zurücksetzen und Debug.

[![Einstellungen](/images/ide-help/display.webp)](/images/ide-help/display.webp)

## Editor

- **Inaktiven Code abblenden** (standardmäßig an): blendet die `#if`-Blöcke ab, die die aktuellen Schlüsselwörter nicht kompilieren, und färbt ihre Symbole grau. Welche Blöcke kompiliert werden, folgt [Analyzer und Schlüsselwörter](?doc=analyzer-keywords). Derselbe Schalter steht oben im Analyzer-Panel.
- **Abblendstärke**: Leicht, Mittel (Standard) oder Stark, wie weit abgeblendeter Code verblasst. Leicht lässt ihn in seinen Farben gut lesbar.
- **Lange Zeilen umbrechen** (standardmäßig aus): lange Zeilen brechen an der Editorbreite um, sodass Sie nicht seitlich scrollen müssen.
- **Code-Zoom**: dieselbe Steuerung wie der Zoom unten rechts im Editor. Breite und schmale Bildschirme merken sich ihren Zoom getrennt; ein Klick auf die Prozentzahl stellt den Standard wieder her.

## Verlauf und Daten

- **Letzter Verlauf** öffnet beim nächsten Mal Ihre letzten Tabs und den Zustand jeder Seite wieder. Ein Verlauf, der nicht mehr zu den Daten der Website passt (etwa nachdem ein Deployment Dateien geändert hat), wird von selbst verworfen. **Verlauf löschen** löscht nur diesen Verlauf.
- **Arbeitsbereichsdaten**: **Daten zurücksetzen** löscht alle Arbeitsbereich-Dateien samt Tabs und Shader- und Pass-Auswahl. Es fragt vorher nach und kann nicht rückgängig gemacht werden; exportieren Sie benötigte Dateien vorher als ZIP.

## Einstellungen zurücksetzen

Jede Schaltfläche setzt eine Gruppe auf die Standardwerte zurück; **Alles zurücksetzen** setzt nach einer Bestätigung alle Gruppen zurück. Arbeitsbereich-Dateien, Verlauf und Debug bleiben unberührt. Fahren Sie über eine Schaltfläche, um zu sehen, was sie umfasst.

- **Editor**: Abblenden und seine Stärke, Zeilenumbruch, Code-Zoom (breite und schmale Bildschirme) und die Breite der Seitenleiste.
- **Schlüsselwörter**: die Material-Voreinstellung, die Rendering-Umgebung (samt Plattform) und Ihre hinzugefügten Schlüsselwörter.
- **Shader und Pass**: der für jede Datei gewählte Shader und Pass. Um nur die aktuelle Datei zurückzusetzen, verwenden Sie **Shader und Pass zurücksetzen** im Analyzer-Panel.

## Debug: Laufzeitverfolgung

Für Entwickler. Eingeschaltet protokolliert sie in der Browserkonsole, was die Seite und der Analyse-Worker tun. Sie wirkt sofort ohne Neuladen, und das Zurücksetzen ändert sie nicht. Wenn Sie ein Problem melden, hilft ein Konsolenprotokoll sehr, die Ursache zu finden.
