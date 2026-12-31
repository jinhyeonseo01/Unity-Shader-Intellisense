---
title: Arbeitsbereiche
summary: Shader in einem virtuellen Assets-Ordner im Browser schreiben und ändern
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**Arbeitsbereiche** geben Ihnen einen virtuellen Ordner `Assets/` im Browser, in dem Sie Shader schreiben können. Binden Sie die Paket-Shader ein, und Gehe zu Definition, Hover, Vervollständigung und Schlüsselwort-Analyse funktionieren wie auf der Seite „Shaders“. Ein echtes Unity-Projekt wird nicht berührt.

[![Einen Shader in einem Arbeitsbereich bearbeiten](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## Loslegen

1. Öffnen Sie **Arbeitsbereiche** im Hauptmenü.
2. Verwenden Sie **Neue Datei** und **Neuer Ordner** im Kopf des Dateien-Panels oder einen Rechtsklick auf einen Ordner. Geben Sie den Namen direkt im Baum ein und drücken Sie `Enter`; `Esc` bricht ab.
3. Steht der Modus in der Werkzeugleiste auf **Bearbeiten**, können Sie die Datei sofort ändern. **Ansicht** macht sie schreibgeschützt.
4. Änderungen werden beim Tippen im Browser gespeichert. `Ctrl(Cmd)+S` speichert den aktuellen Zustand sofort.

## Mehrere Arbeitsbereiche

Der Name des Arbeitsbereichs rechts in der Zeile `Assets` öffnet das Arbeitsbereichsmenü. Getippter Text landet im Suchfeld oben und filtert die Liste. Jede Zeile zeigt die Dateizahl und die letzte Änderung, der offene Bereich ist abgehakt; ein Klick wechselt dorthin.

- **Neuer Arbeitsbereich**: leer, mit einem Start-Shader (URP Unlit), der gleich geöffnet wird, oder aus einem ZIP gefüllt und nach der Datei benannt.
- **Arbeitsbereich duplizieren**: kopiert den offenen Bereich als „<Name> Kopie“ und öffnet dieselbe Datei.
- **Arbeitsbereich umbenennen**, `F2` in der Zeile `Assets` oder **Umbenennen...** in ihrem Kontextmenü: Der neue Name wird an der Stelle der Schaltfläche getippt. `Enter` speichert, `Esc` bricht ab.
- **Arbeitsbereich löschen** fragt zuerst. Mindestens ein Arbeitsbereich bleibt immer.

Ein leerer Arbeitsbereich zeigt unter der Zeile `Assets` **Neuer Shader**, **Neue Vorlage** (die Vorlagenliste) und **ZIP importieren…** und erinnert daran, dass **In Arbeitsbereich kopieren** Paket-Shader hereinholt.

## Dateivorlagen

| Vorlage | Beginnt mit |
|---|---|
| `.shader` (URP Unlit) | Der Standard für `.shader`. Ein unbeleuchteter Shader nach dem Vorbild von URP Unlit.shader: Textur, Farbe, Alpha Clip und Nebel in einem Forward-Pass, der GBuffer-Pass, den der Deferred-Renderer zeichnet, sowie DepthOnly- und DepthNormalsOnly-Passes |
| `.shader` (URP Unlit, getrennte Passes) | Derselbe Shader, aufgeteilt wie in URP: Die `.shader` deklariert die Passes und bindet `<Name>Input.hlsl`, `<Name>ForwardPass.hlsl` und `<Name>GBufferPass.hlsl` ein |
| `.shader` (URP Lit, PBR) | Ein PBR-Shader nach dem Vorbild von URP Lit.shader: Forward- und GBuffer-Pass mit gemeinsamer Vertex-Stufe, Normal Map, Schatten, Lightmaps und Probe-GI, dazu ShadowCaster-, DepthOnly-, DepthNormals- und Meta-Passes |
| `.shader` (URP Lit, getrennte Passes) | Derselbe Shader, aufgeteilt wie in URP: `<Name>Input.hlsl`, `<Name>PassCommon.hlsl` (die gemeinsame Vertex-Stufe), `<Name>ForwardPass.hlsl` und `<Name>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | Ein reiner Forward-Shader mit Beleuchtung, Normal Map, Schatten, zusätzlichen Lichtern, Lightmaps und Probe-GI, dazu ShadowCaster-, DepthOnly-, DepthNormalsOnly- und Meta-Passes |
| `.shader` (uGUI Image / Canvas UI) | Ein UI-Shader, der den Mask-Stencil, `UNITY_UI_CLIP_RECT` und `UNITY_UI_ALPHACLIP` behandelt |
| `.shader` (URP Fullscreen Blit / PostFX) | Ein Vollbildeffekt auf Basis von `Blit.hlsl` aus Core (`Vert`, `_BlitTexture`) |
| `.shader` (URP Particles Unlit) | Ein vollständig in der Datei ausgeschriebener Partikel-Shader: Vertexfarbe, Blend-Modus, Nebel und weiche Partikel |
| `.urtshader` (Unified RT) | Ein Einstiegspunkt für Unified Ray Tracing und eine zugehörige HLSL-Datei. Die Analyse verwendet das Compute-Backend. |
| `.hlsl` (URP helper include) | Eine Hilfsfunktion für das Hauptlicht mit `Core.hlsl` und `Lighting.hlsl` |
| `.hlsl` (Shader Graph Custom Function) | Eine Custom Function für Shader Graph im File-Modus (`_float` und `_half`) |
| `.hlsli` / `.cginc` | Ein gemeinsam genutzter Helfer mit Include Guard |
| `.compute` (RWTexture kernel) | Ein Beispiel-Kernel `CSMain` |
| `.txt` | Eine leere Datei |

Speichern können Sie Dateien vom Typ `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute` und `.txt`; ein Name ohne eine dieser Endungen erhält `.hlsl`. **Neue Datei** beginnt mit der Standardvorlage der eingegebenen Endung. **Neu aus Vorlage** im Kontextmenü beginnt mit einer beliebigen Vorlage von oben, deren Dateiname zum Ändern markiert ist.

Die Vorlagen mit getrennten Passes legen alle ihre Dateien auf einmal nebeneinander an. Ist ein Name vergeben, bekommt jede Datei der Gruppe dieselbe Nummer (`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …), und die Includes folgen ihr.

## Mit dem Dateibaum arbeiten

Wenn das Dateien-Panel den Fokus hat:

- `↑`/`↓` wechseln die Zeile, `→` öffnet einen Ordner, `←` schließt ihn oder springt zum übergeordneten Ordner (dieselben Tasten wie im Dateien-Panel von Shaders).
- `F2` benennt direkt um (der Name ohne Endung ist markiert).
- `Entf` oder `Rücktaste` löscht die Auswahl. Ein einzelner Eintrag geht sofort, und **Rückgängig** erscheint einige Sekunden in der Werkzeugleiste; bei mehreren wird zuerst gefragt.
- `Ctrl(Cmd)+Z` macht das letzte Verschieben, Umbenennen oder Löschen im Baum rückgängig (der Editor hat sein eigenes Rückgängig).
- `Ctrl(Cmd)+C` / `X` / `V` kopieren, ausschneiden und einfügen; `Ctrl(Cmd)+D` dupliziert.
- `Ctrl(Cmd)+Umschalt+C` kopiert den relativen Pfad (relativ zu `Assets`, z. B. `Shaders/Toon.hlsl`).
- `Ctrl(Cmd)` und `Umschalt` wählen mehrere Einträge. Löschen und Ziehen nehmen alle; die übrigen Befehle gelten für den zuletzt gewählten.
- Das Kontextmenü enthält Öffnen, Im Graphen anzeigen (die Graph-Seite mit dieser Datei als Wurzel), Neue Datei, Neu aus Vorlage, Neuer Ordner, Ausschneiden, Kopieren, Einfügen, Duplizieren, Relativen Pfad kopieren, Umbenennen, Löschen, Alle einklappen und Alle ausklappen.

Ziehen und Ablegen:

- Auf einem Ordner abgelegte Einträge werden verschoben; die ganze Auswahl wandert mit. Mit gedrückter `Ctrl`-Taste (`Option` auf dem Mac) wird kopiert.
- Kurz über einem geschlossenen Ordner verweilen öffnet ihn. Nahe dem oberen oder unteren Rand scrollt der Baum.
- Ist der Name dort schon vergeben, wählst du **Ersetzen** oder **Beide behalten** (ein nummerierter Name).
- Vom Computer hereingezogene Dateien und Ordner werden in diesen Ordner importiert, ein ZIP wird entpackt. Nicht unterstützte Dateien werden übersprungen.
- Dateien aus dem Baum auf dem Editor oder der Tableiste ablegen öffnet sie.

Die Wurzel `Assets` lässt sich weder verschieben noch löschen; sie umzubenennen benennt den Arbeitsbereich um.

## Eine Paketdatei ändern — In Arbeitsbereich kopieren

Dateien auf der Seite „Shaders“ sind schreibgeschützt. Rechtsklick auf einen Tab oder eine Datei in der Liste → **In Arbeitsbereich kopieren** kopiert sie nach `Assets/Localized/...` und wechselt zu den Arbeitsbereichen. Aus `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader` wird zum Beispiel `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. Das Original bleibt unverändert, und Sie experimentieren mit der Kopie.

## Include-Pfade

- Binden Sie Paketdateien mit demselben Pfad wie in Unity ein: `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- Zwischen Dateien des Arbeitsbereichs verwenden Sie einen relativen Pfad (`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`) oder einen Pfad `Assets/...`. **Relativen Pfad kopieren** im Baum liefert den genauen Pfad.

## Probleme und Schnellkorrekturen

Beim Bearbeiten unterstreicht der Editor Probleme in der Datei: rot Code, den der Compiler von Unity ablehnt (ein unbekannter Typ, ein Konstruktor mit falscher Komponentenzahl, ein Aufruf, zu dem keine Überladung passt, ein Swizzle, den der Typ nicht hat, ein Member, den die Struktur nicht deklariert, ein `#pragma vertex`, dessen Funktion es nicht gibt, eine Funktion, die nie ihren Wert zurückgibt, ein Syntaxfehler, ein doppelt deklarierter Name, eine Einstiegsfunktion ohne Semantik), gelb Warnungen (ein Name, den keine eingebundene Datei deklariert, ein Vektor, der stillschweigend Komponenten verliert, eine lokale Variable, die nie verwendet wird). In einer `.shader`-Datei werden die Namen in `Properties` mit den HLSL-Variablen abgeglichen, die sie setzen, etwa eine Eigenschaft ohne Variable, ein Typ, der den Wert nicht aufnehmen kann, oder ein Toggle, dessen Keyword kein Pass deklariert; blau markiert, was nur den SRP Batcher daran hindert, den Shader zu zeichnen. Zeigen Sie auf die Unterstreichung, um die Meldung zu lesen. Manche haben eine Korrektur: **Quick Fix…** im Hover oder die Glühbirne am Zeilenanfang. C#-Gewohnheiten wie `Vector3`, `Mathf.Lerp` und `new float3(...)` werden in ihre HLSL-Form korrigiert, ebenso GLSL-Namen wie `vec3` und `mix`. Ein falsch geschriebener Name oder ein ShaderLab-Wort wird durch das ähnlichste ersetzt, eine unbenutzte lokale Variable entfernt.

## ZIP exportieren und laden

- **ZIP exportieren** (Menü **⋯** des Explorers): lädt den ganzen Arbeitsbereich als ZIP herunter. Die Pfade im ZIP lassen `Assets/` weg.
- **ZIP laden** (Menü **⋯** des Explorers): Wählen Sie ein ZIP und dann die Dateitypen für den Import. Dateien am selben Pfad werden überschrieben.

## Per Link oder Einbettung teilen

In den Arbeitsbereichen komprimieren **Link kopieren** und **Einbettung kopieren** die Dateien des Arbeitsbereichs in die Adresse, sodass jeder, der sie öffnet, dieselben Dateien erhält. Eine Einbettung ist standardmäßig schreibgeschützt; hängen Sie `embedMode=editable` an die Adresse an, um die Einbettung eines Arbeitsbereichs bearbeitbar zu machen. Ein großer Arbeitsbereich ergibt eine lange Adresse, die Chat-Apps abschneiden können; schicken Sie dann besser ein ZIP.
