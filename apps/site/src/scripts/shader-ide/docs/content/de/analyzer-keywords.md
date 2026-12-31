---
title: Analyzer und Schlüsselwörter
summary: Shader und Pass, Rendering-Umgebung, Material-Voreinstellungen und Schlüsselwörter sowie abgeblendeter Code
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Ein Unity-Shader wird für jede Kombination von Schlüsselwörtern anders kompiliert. Ob ein Schlüsselwort, das wie `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` deklariert ist, eingeschaltet ist, entscheidet, welche `#if`-Blöcke mitkompiliert werden und welche wegfallen. Die IDE wertet `#if` mit den von Ihnen gewählten Schlüsselwörtern aus und **blendet die Blöcke ab, die nicht kompiliert werden**. Gehe zu Definition und Hover folgen ebenfalls dem eingeschalteten Zweig.

Im Arbeitsbereich können Hover, Vervollständigung, Signaturhilfe und der Sprung zur Definition eine temporäre Schlüsselwortkombination für die inaktive Zeile am Cursor verwenden. Im Hover steht vor jedem zusätzlich verwendeten Schlüsselwort ein `+`. Das ausgewählte Analyseprofil steuert weiterhin die Abdunklung.

Im Arbeitsbereich bietet die Vervollständigung nach `#` und `#pragma` Direktiven an. In `#if`-Bedingungen schlägt sie deklarierte Schlüsselwörter und vordefinierte Makros des Passes vor.

[![#if-Blöcke, die mit den aktuellen Schlüsselwörtern nicht kompiliert werden, sind abgeblendet](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

Diese Schlüsselwörter wählen Sie im **Analyzer**.

## Analyzer öffnen

- Die Schaltfläche **Analyzer** (eine Lupe) in der linken Leiste. Sie öffnet ihn im Seitenbereich; ein weiterer Klick klappt ihn zu. Auf schmalen Bildschirmen sitzt die Schaltfläche am linken Ende der Editor-Werkzeugleiste, und der Analyzer öffnet sich als Schublade über dem Editor.
- Oben im Bereich steht eine Zusammenfassung, darunter drei Abschnitte: **Shader und Pass**, **Rendering-Umgebung** und **Schlüsselwörter**. Das ⓘ neben einem Abschnittstitel öffnet diese Seite.

[![Analyzer-Panel](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## Die Zusammenfassung

Der Kasten oben zeigt, womit die Datei gerade analysiert wird.

- Shader und Pass, etwa `Lit.shader › ForwardLit (UniversalForward)`.
- Wie viele Schlüsselwörter die Rendering-Umgebung im Forward-Pass einschaltet und wie viele davon Sie von Hand geändert haben. Fahren Sie über die zweite Zahl, um zu sehen, welche. **Zurücksetzen** stellt für sie die Werte der Umgebung wieder her.
- Der Schalter **Inaktiven Code abblenden**. Es ist dieselbe Einstellung wie in den [Einstellungen](?doc=display-settings), Sie können ihn also umschalten, während Sie Schlüsselwörter ändern.

## Shader und Pass

Ein `.hlsl`-Header kennt seine Schlüsselwörter nicht von selbst: Sie werden im Shader-Pass deklariert, der ihn einbindet.

- **Shader**: der Shader, der diesen Header verwendet. Anfangs ist es der, in dem der Index den Header analysiert. `LitForwardPass.hlsl` etwa bekommt `Lit.shader`.
- **Pass**: die Passes dieses Shaders, die diese Datei einbinden, mit Namen und LightMode-Tag. **Automatisch** ist der Pass, den der Index verwendet: zuerst ein Forward-Pass, sonst der mit den wenigsten Dateien (`Automatisch: ForwardLit (UniversalForward)`). Wählen Sie einen anderen Pass, um die Datei stattdessen darin zu analysieren.
- Eine `.shader`-Datei hat eigene Passes, ihr Shader ist also die Datei selbst. Sie wird in jedem Pass analysiert, und das eigene Programm eines Passes erscheint so, wie dieser Pass es kompiliert. Code, den mehrere Passes teilen, etwa `HLSLINCLUDE`, kann in jedem anders kompiliert werden; **Pass** wählt, wie er erscheint: Abblendung, Symbolfarben, Hover und Gehe zu Definition folgen diesem Pass. **Automatisch** ist der Forward-Pass (sonst der erste Pass).
- Eine `.compute`-Datei hat Kernel statt Passes. Unity kompiliert sie für jeden Kernel, mit den Makros hinter seinem Namen in `#pragma kernel`. **Pass** listet deshalb die Kernel auf und wählt, für welchen die Datei erscheint. **Automatisch** ist der erste Kernel.
- Ein Header, den kein Shader-Pass einbindet, und eine Workspace-Datei werden für sich analysiert.

## Rendering-Umgebung

Hier wählen Sie Einstellungen so, wie im Inspector des URP Asset in Unity. Die IDE analysiert mit den URP-Schlüsselwörtern und Plattform-Defines, die diese Einstellungen einschalten.

- **Plattform**: die Grafik-API, für die Sie bauen (D3D11, Vulkan Android, Metal iOS …). Jede Plattform ändert die Defines, die Unity hinzufügt (`SHADER_API_*`, `UNITY_NO_DXT5nm` usw.). Plattformen, die nicht direkt gemessen werden konnten, sind als **abgeleitet** markiert. Standard ist D3D12: Damit zeichnet der Windows-Editor der Unity-Version dieser Quellen ein neues Projekt.
- **Umgebungs-Voreinstellung**: **PC Forward+** (das PC_RPAsset der URP-Vorlage), dasselbe Asset mit anderem Rendering-Pfad (**PC Forward**, **PC Deferred**, **PC Deferred+**), **Mobile Forward** (Mobile_RPAsset) und **Aus** (keine URP-Schlüsselwörter). Ändern Sie einen Wert in den Gruppen darunter, wird daraus **Benutzerdefiniert**. Szenenannahmen, Plattform und die Player-Einstellungen bleiben, wie sie sind.
- Die Einstellungen darunter sind danach geordnet, wo Unity sie festlegt. **Qualitätsstufe** enthält, was sich mit der Qualitätsstufe ändert: **URP Asset** (Lichter, Schatten, Probes, MSAA), **Renderer** (Rendering-Pfad), **Renderer Features** (SSAO, Decals, Screen-Space-Reflexionen und mehr) und **Quality**. **Das ganze Projekt** hat einen Wert für alle Qualitätsstufen: **Graphics** (Belichtung, Lichtabfall, Rotation von Reflection Probes) und **Player** (Farbraum, Normal-Map-Kodierung); die Player-Einstellungen ändern keine Schlüsselwörter, sondern die Defines, die Unity hinzufügt. **Szene und Kamera (angenommen)** ist, was die Einstellungen allein nicht festlegen: ob das Hauptlicht Schatten wirft, ob ein Licht ein Cookie hat, der Lighting-Modus gemischter Lichter, Nebel und so weiter.
- Die Abschnitte innerhalb einer Gruppe sind anfangs zugeklappt; ein zugeklappter Titel fasst die wichtigsten Werte zusammen. **Einstellung suchen** ganz oben lässt nur Einstellungen mit passendem Namen stehen.

Andere Passes wie GBuffer und DepthNormals werden mit den Schlüsselwörtern analysiert, die zu ihnen passen (Deferred schaltet `_RENDER_PASS_ENABLED` zum Beispiel nur im GBuffer-Pass ein).

## Material-Voreinstellungen

Die **Material-Voreinstellung** oben unter **Schlüsselwörter** wählt die Schlüsselwörter, die das Material und das Objekt einschalten. Die Rendering-Umgebung bleibt unberührt, jede Voreinstellung passt also zu jeder Umgebungs-Voreinstellung.

| Voreinstellung | Pass | Was sie einschaltet |
|---|---|---|
| None | — | Keine Material-Schlüsselwörter |
| Lit | Lit ForwardLit | GPU Instancing, Normal-, Metallic-, Occlusion- und Emission-Maps |
| ComplexLit | ComplexLit ForwardLit | Lit plus Clear Coat (`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | Lightmaps, Normal- und Mask-Maps, Höhenüberblendung, Terrain-Normalen pro Pixel |
| Lit + Lightmaps | Lit ForwardLit | Lit auf einem Objekt mit Lightmap (`LIGHTMAP_ON`, gerichtete Lightmaps). Für Shadowmask stellen Sie in den Annahmen zur Szene den **Beleuchtungsmodus für Mixed-Lichter** ein |
| Lit + DOTS Instancing | Lit ForwardLit | DOTS Instancing (Entities Graphics) statt GPU Instancing |
| Lit + Motion Vectors | Lit MotionVectors | GPU Instancing, LOD Cross-Fade, vorberechnete Geschwindigkeit |
| Lit + XR Single Pass | Lit ForwardLit | Lit plus XR Single Pass Instanced (`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU Instancing |
| SimpleLit | SimpleLit ForwardLit | GPU Instancing, Normal-, Specular- und Emission-Maps |
| BakedLit | BakedLit BakedLit | GPU Instancing, Normal-Map, Lightmaps (`LIGHTMAP_ON`, gerichtete Lightmaps) |
| Particles Unlit | ParticlesUnlit ForwardLit | Transparente Oberfläche, weiche Partikel |
| Particles Lit | ParticlesLit ForwardLit | Transparente Oberfläche, Normal-Map, weiche Partikel |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU Instancing, beste Windqualität, Normal-Map, Farbtonvariation |

Andere Konfigurationen sind eine Umgebungs-Voreinstellung plus eine Einstellung: Deferred und Deferred+ sind Umgebungs-Voreinstellungen, Decals stehen unter **Renderer Features**, die Rotation von Reflection Probes unter **Graphics**, Adaptive Probe Volumes unter **URP Asset**, und ein Licht mit Cookie ist eine Annahme zur Szene.

Ändern Sie nach der Wahl einer Voreinstellung ein Schlüsselwort, wird ihr Name zu **Benutzerdefiniert**.

## Schlüsselwörter

[![Liste der Schlüsselwörter](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

Unter der Material-Voreinstellung schalten Sie Schlüsselwörter einzeln ein und aus. Ein Klick auf eine Zeile schaltet um; fahren Sie über die Zeile, um zu sehen, wo sie deklariert ist oder was sie bewirkt.

- Das Suchfeld findet Schlüsselwörter nach Namen und klappt die Gruppen mit einem Treffer auf.
- Ein Klick auf einen Gruppentitel klappt die Gruppe zu oder auf; die Zahl daneben zählt ihre Einträge. Nur **Schlüsselwörter dieses Shaders** ist anfangs aufgeklappt.
- **Schlüsselwörter dieses Shaders** listet die Schlüsselwörter je `#pragma`-Zeile (Schlüsselwortgruppe). Eine Gruppe mit einem Schlüsselwort (`multi_compile _ _FOG`) ist ein Schalter; eine Gruppe mit mehreren ist eine Liste, aus der Sie eines wählen (**Aus** schaltet die ganze Gruppe aus). Bei einem Schlüsselwort, das die Rendering-Umgebung festlegt, steht der Grund: **Ein** mit den Einstellungen, die es eingeschaltet haben, oder **Aus** mit den Einstellungen, von denen eine einzige Änderung es einschalten würde.
- Schalten Sie ein Schlüsselwort, das die Rendering-Umgebung festlegt, ein oder aus, wird seine Zeile als **geändert** markiert, mit einer Zeile, die sagt, in welche Richtung. Die Zusammenfassung zählt diese Änderungen, und **Zurücksetzen** macht sie rückgängig.

| Abschnitt | Inhalt |
|---|---|
| Schlüsselwörter dieses Shaders | Alle Schlüsselwörter, die die Passes, in denen diese Datei analysiert wird, mit `#pragma` deklarieren. Schlüsselwörter, die auch in einem Abschnitt weiter unten stehen, nennen diesen |
| URP Asset / Renderer | Haupt- und zusätzliche Lichter, Schatten und weiche Schatten, Light Layers und Cookies, der Rendering-Pfad (Cluster Light Loop, Native Render Pass, G-Buffer-Normalen), Rendering Layers, LOD Cross-Fade, Alpha-Ausgabe, Lichtabfall, Belichtung |
| GI / Probes | Probe Volumes, SH-Auswertung, Überblendung, Box Projection und Atlas von Reflection Probes, bikubisches Lightmap-Sampling, Shadowmask- und Subtractive-Mischung |
| Renderer Features | Schlüsselwörter, die ein Renderer Feature einschaltet: Screen-Space Ambient Occlusion und Irradiance, Screen-Space-Schatten, DBuffer-Decals, Screen-Space-Reflexionen, volumetrischer Nebel |
| Objekt-/Engine-Zustand | Schlüsselwörter, die die Engine pro Draw setzt: Lightmaps am Objekt, Instancing, Nebelmodus, XR-Stereo, der Schatten-Pass für Punktlichter, Debug-Ansichten |
| Material | Schlüsselwörter, die der Material-Inspector setzt (Lit, SimpleLit, ComplexLit, Terrain, Particles), etwa `_NORMALMAP` und `_EMISSION` |
| Shader Graph | Defines, die Shader Graph in die erzeugten Shader schreibt: `SHADERGRAPH_PREVIEW` (alle Vorschauen im Graph-Editor) und `SHADERGRAPH_PREVIEW_MAIN` (die Hauptvorschau). Schalten Sie sie ein, um eine Custom-Function-Datei so zu lesen, wie eine Vorschau sie kompiliert. Wie die Unity-Einstellungen sind sie auch ohne Deklaration definiert |
| Unity Player Settings | Defines, die Unity aus den Player Settings setzt, keine Schlüsselwörter (Farbraum, Lightmap- und Normal-Map-Kodierung, Shader-Präzision, Virtual Texturing, Vulkan Pre-Transform). Eingeschaltet sind sie auch ohne Deklaration als 1 definiert |
| Post-Processing | Schlüsselwörter der Passes für Post-Processing, Final Blit, HDR-Ausgabe, Upscaling und Lens Flare |
| 2D / Natur / Hilfsmittel | Schlüsselwörter für 2D-Lichter und Sprites, SpeedTree, Deferred Lighting, SSAO, Screen-Space-Reflexionen sowie Copy- und Blit-Passes |
| Eigene Schlüsselwörter | Namen, die in keiner Liste stehen und von Ihnen hinzugefügt wurden (**Hinzufügen**). In diesem Browser gespeichert |

> Von einer Gruppe (`multi_compile _ A B C`) ist immer nur ein Schlüsselwort eingeschaltet. **Schlüsselwörter dieses Shaders** hält sich an diese Regel. Mehrere Schlüsselwörter derselben Gruppe in den anderen Gruppen einzuschalten, ergibt eine Kombination, die Unity nie kompiliert.

## Speichern und zurücksetzen

- Rendering-Umgebung, Schlüsselwörter und Ihre eigenen Schlüsselwörter werden in diesem Browser gespeichert.
- **Einstellungen exportieren** und **Einstellungen importieren** unten im Bereich speichern die Schlüsselwort-Kombination und die Rendering-Umgebung (Plattform, Einstellungen, Szenenannahmen, geänderte Schlüsselwörter) in eine Datei und laden sie wieder. Eine ältere Datei ohne Umgebung behält beim Import die aktuelle Umgebung; Schlüsselwörter, die davon abweichen, gelten als geändert.
- **Shader und Pass zurücksetzen** stellt Shader und Pass der aktuellen Datei wieder auf automatisch.
- **Zurücksetzen** in der Zusammenfassung stellt nur die von Ihnen geänderten Schlüsselwörter auf die Werte der Umgebung zurück.
- **Alles zurücksetzen** in den [Einstellungen](?doc=display-settings) setzt alles auf den Anfang zurück, Schlüsselwörter, Voreinstellungen und Rendering-Umgebung eingeschlossen.
