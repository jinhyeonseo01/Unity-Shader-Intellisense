import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — Shader-IntelliSense für Unity 6 URP`,
    edit: `Shader-Arbeitsbereich-Editor | ${SITE_NAME}`,
    index: `HLSL-Symbolindex | ${SITE_NAME}`,
    graph: `Include-Graph | ${SITE_NAME}`,
    docs: `Hilfe und Anleitungen | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "Shader-IDE im Browser für das aktuelle Unity 6 URP: Shader-IntelliSense mit Definition, Referenzen, Hover-Infos und Keyword-Varianten, wie Unity kompiliert.",
    edit: "Bearbeiten Sie eigene .shader- und .hlsl-Dateien auf Basis von Unity 6 URP/Core im Browser, mit demselben IntelliSense, Ordnern, ZIP-Import und -Export und Freigabelinks.",
    index: "Durchsuchen Sie jede HLSL-Funktion, jedes Struct, Makro und jede Variable der Unity 6 URP/Core-Shader und springen Sie zur Definition.",
    graph: "Verfolgen Sie die #include-Beziehungen zwischen den Shader-Dateien von Unity 6 URP/Core in einem interaktiven Graphen.",
    docs: `Anleitungen zu ${SITE_NAME}: die Oberfläche, Schlüsselwortvarianten, der Analyzer, die Anzeigeeinstellungen, Arbeitsbereiche und Tastenkürzel.`,
  },
  pageIntros: {
    code: {
      heading: "Unitys Shader-Bibliothek wie in einer IDE lesen",
      body: "Öffnen Sie jede Shader-Datei aus URP, Core oder Built-in und folgen Sie ihr so, wie Unity sie kompiliert: zur Definition springen, Referenzen finden, Hover-Infos lesen und Schlüsselwörter umschalten, um zu sehen, welche #if-Zweige aktiv bleiben.",
      points: ["Definitionen und Referenzen über URP, Core und Built-in", "Hover-Infos mit Typen, Signaturen und Doc-Kommentaren", "Schlüsselwortvarianten mit abgedunkelten inaktiven #if-Zweigen", "Gliederung, Dateisuche und Links auf eine Zeile"],
    },
    edit: {
      heading: "Shader in einem Arbeitsbereich im Browser schreiben",
      body: "Ein Arbeitsbereich ist ein virtueller Assets-Ordner für .shader- und .hlsl-Dateien. Binden Sie die URP- und Core-Bibliotheken ein, und Gehe zu Definition, Hover, Vervollständigung und Schlüsselwortanalyse funktionieren wie in den Paketquellen. Ihre Arbeit wird im Browser gespeichert.",
      points: ["Vorlagen für URP Unlit, Simple Lit, UI, Vollbild-Blit, Partikel und Compute", "Mehrere Arbeitsbereiche mit ZIP-Import und -Export", "Einen Arbeitsbereich als Link teilen", "Paket-Shader mit In Arbeitsbereich kopieren übernehmen"],
    },
    index: {
      heading: "Jedes HLSL-Symbol durchsuchen",
      body: "Der Index durchsucht rund 12.000 Funktionen, Makros, Variablen, Structs und Constant Buffer der Pakete URP, Core und Built-in. Filtern Sie nach Art, Paket und Dateityp und öffnen Sie die Definition an ihrer Zeile.",
      points: ["Suche nach einem Namensteil, ohne Groß- und Kleinschreibung", "Filter für Art, Paket und Dateityp", "Signatur, Datei und Zeile bei jedem Treffer", "Eigene Seiten für wichtige Symbole"],
    },
    graph: {
      heading: "#include-Beziehungen folgen",
      body: "Der Graph zeigt die #include-Beziehungen rund um einen Shader oder Header: die Dateien, die er einbindet, oder die Dateien, die ihn verwenden. Wählen Sie Wurzel, Richtung und Tiefe und öffnen Sie die Datei jedes Knotens im Editor.",
      points: ["Richtungen Bindet ein und Eingebunden von", "Einstellbare Tiefe, wiederholte Includes gezählt", "Dateien des Arbeitsbereichs nach den Regeln des Editors aufgelöst", "Datei jedes Knotens auf der Seite Shaders öffnen"],
    },
    docs: {
      heading: "Anleitungen zu jedem Teil der IDE",
      body: "Kurze Anleitungen erklären die Oberfläche, das Lesen und Durchsuchen von Code, Schlüsselwortvarianten und den Analyzer, die Anzeigeeinstellungen, Arbeitsbereiche und Tastenkürzel.",
    },
  },
  noscript: {
    heading: "IntelliSense für Unity URP/Core-Shader",
    description:
      "Mit dieser IDE erkunden Sie den Shader-Code von Unity 6 URP/Core, springen zwischen Definitionen und Referenzen, bearbeiten Arbeitsbereiche und durchsuchen Symbolindex und Graph.",
    filesHeading: "Repräsentative Shader-Dateien",
    routesHeading: "IDE-Seiten",
    routeLabels: {
      code: "Shaders",
      edit: "Arbeitsbereiche",
      index: "Index",
      graph: "Graph",
      docs: "Dokumente",
    },
  },
  introPanel: {
    showLabel: "Einführung anzeigen",
    hideLabel: "Einführung ausblenden",
    homeLabel: "Start",
    browserRequirements: "Erfordert JavaScript und einen modernen Browser.",
    sourceIndexHeading: "Vollständiger Index des Shader-Quellcodes",
    sourceIndexLabel: "Index des Shader-Quellcodes",
    symbolIndexLabel: "HLSL-Symbolindex",
    featureList: [
      "Navigation im Shader-Quellcode von Unity 6 URP/Core",
      "Gehe zu Definition, Referenzen und Autovervollständigung",
      "Bearbeitung von Arbeitsbereichen mit ZIP-Import und -Export",
      "Symbolindex und Erkundung des Include-Graphen",
    ],
  },
  helpSections: {
    start: "Erste Schritte",
    reading: "Code lesen",
    analysis: "Analyse und Einstellungen",
    workspace: "Arbeitsbereiche",
    reference: "Referenz",
  },
};
