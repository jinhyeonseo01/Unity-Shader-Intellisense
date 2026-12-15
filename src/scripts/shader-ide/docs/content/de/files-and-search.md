---
title: Dateien finden
summary: Suche und Filter im Dateien-Panel, der Tab „Dateien“ und eine eigene Seite für jede Datei
section: reading
order: 10
updated: 2026-12-10
---

## Dateien-Panel

Das Dateien-Panel links ist ein Baum nach Paketen: **URP**, **URP Config**, **Core** und **Built-in** (ältere `.cginc`), in dieser Reihenfolge. Die Zahl neben einem Ordner gibt an, wie viele Dateien er enthält. Klicken Sie auf eine Datei, um sie in einem Editor-Tab zu öffnen. Mit der Tastatur wechseln `↑`/`↓` die Zeile, `→` öffnet einen Ordner, `←` schließt ihn oder springt zum übergeordneten Ordner, und `Ctrl(Cmd)+Umschalt+C` kopiert den relativen Pfad.

## Suche und Filter

[![Dateisuche und Filter](/images/ide-help/files-filter.webp)](/images/ide-help/files-filter.webp)

- Geben Sie einen Teil eines Dateinamens oder Pfads in das Suchfeld ein, und der Baum wird zur Ergebnisliste. Die Suche ignoriert Groß- und Kleinschreibung, der passende Teil wird hervorgehoben.
- Die Filter-Schaltfläche rechts neben dem Suchfeld schränkt die Suche nach **Paket** und **Dateityp** ein (`.shader`, `.hlsl`, `.cginc`, `.compute`). Die Schaltfläche zeigt, wie viele Filter aktiv sind.
- Drücken Sie `/` oder `Ctrl(Cmd)+P` an beliebiger Stelle im Editor, um zum Suchfeld zu springen.

## Tabs und Kontextmenü

- Ziehen Sie Tabs, um sie neu anzuordnen. `Ctrl(Cmd)+W` schließt den aktuellen Tab.
- Ein Rechtsklick auf einen Tab oder eine Datei in der Liste bietet:
  - **Öffnen**: öffnet die Datei in einem Editor-Tab (in der Dateiliste).
  - **Im Graphen anzeigen**: öffnet die Graph-Seite mit dieser Datei als Wurzel.
  - **Relativen Pfad kopieren**: kopiert die Dateibezeichnung, etwa `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl`.
  - **Datei exportieren**: lädt die Datei herunter.
  - **In Arbeitsbereich kopieren**: kopiert eine schreibgeschützte Paketdatei in die Arbeitsbereiche, damit Sie sie ändern können. Siehe [Arbeitsbereiche](?doc=workspaces).
  - **Aktuellen Tab schließen**, **Alle Tabs schließen**.
- Ein Rechtsklick auf einen Ordner bietet **Relativen Pfad kopieren**, **Alle einklappen** und **Alle ausklappen** (alles unterhalb dieses Ordners).

## Tab „Dateien“

**Dateien** am rechten Ende des Hauptmenüs ist eine Seite, die alle Quelldateien nach Ordnern auflistet. So können Sie die Liste ohne die IDE durchsehen.

## Eine eigene Seite für jede Datei

Jede Paketdatei hat ihre eigene Adresse. `Lighting.hlsl` etwa liegt unter `/urp/ShaderLibrary/Lighting.hlsl/`. Beim Öffnen startet die IDE mit dieser Datei, und wenn Sie den Streifen **Full source** unten aufklappen, sehen Sie die ganze Quelle als reinen Text. Suchmaschinen finden die Quellen über diese Adressen. Die Adresse ist in allen Sprachen gleich: Die IDE erscheint zuerst auf Englisch und danach in der Sprache, in der Sie sie zuletzt benutzt haben.
