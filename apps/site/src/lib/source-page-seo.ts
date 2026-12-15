// Title and description of a package source file's entry page
// (`/urp/ShaderLibrary/Lighting.hlsl/`). The page is built with them, and the
// IDE sets the same title when it shows a file at that address without
// loading the page, so one address always has one title.
import { BUILTIN_INCLUDE_ROOT, fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { countOf, packageLabelOf } from "./source-list-format.mjs";
import { SITE_NAME } from "./site-config";
import { SEO_DESCRIPTION_BUDGET, appendWhileFits, shortenSeoText, withSiteName } from "./seo";

/** The versions the sources come from: the render pipeline packages and the editor. */
export type SourceVersions = { package: string; editor: string };

/** Built-in CGIncludes ship with the editor; every other source is a render pipeline package file. */
export function sourceVersionOf(fileId: string, versions: SourceVersions): string {
  return fileId.startsWith(`${BUILTIN_INCLUDE_ROOT}/`) ? versions.editor : versions.package;
}

function fileNameOf(fileId: string): string {
  return fileId.slice(fileId.lastIndexOf("/") + 1);
}

// Searches name the file with its package and folder ("URP Lighting.hlsl", "ShaderLibrary/Lighting.hlsl").
export function sourcePageTitle(fileId: string, versions: SourceVersions): string {
  const segments = fileId.slice(fileIdRoot(fileId).length + 1).split("/");
  const folderName = segments.length > 1 ? segments.at(-2) : "";
  return withSiteName(
    `${fileNameOf(fileId)} — ${packageLabelOf(fileId)} ${sourceVersionOf(fileId, versions)}${folderName ? ` ${folderName}` : ""} source`,
    SITE_NAME,
  );
}

// The description says what the page is before what the file holds: the
// file's shader source from the latest Unity release, in a web IDE with
// shader IntelliSense, then what the IDE does with it, then the file's size.
export function sourcePageDescription(
  file: { fileId: string; displayPath: string; lineCount: number; symbolCount: number },
  versions: SourceVersions,
): string {
  const version = sourceVersionOf(file.fileId, versions);
  const origin = file.fileId.startsWith(`${BUILTIN_INCLUDE_ROOT}/`)
    ? `latest Unity ${version} built-in`
    : `latest Unity ${packageLabelOf(file.fileId)} ${version}`;
  const folderPath = file.displayPath.slice(0, file.displayPath.lastIndexOf("/"));
  const lead = shortenSeoText(`${fileNameOf(file.fileId)} — ${origin} shader source in a web IDE with shader IntelliSense.`, SEO_DESCRIPTION_BUDGET);
  // Long file names leave less room: the longest list of features that fits.
  const features = FEATURE_SENTENCES.find((sentence) => lead.length + 1 + sentence.length <= SEO_DESCRIPTION_BUDGET) ?? "";
  return appendWhileFits(lead, [
    features,
    `${countOf(file.lineCount, "line")} and ${countOf(file.symbolCount, "symbol")} in ${folderPath}.`,
  ]);
}

const FEATURE_SENTENCES = [
  "Go to definition, references, hover and keyword variants.",
  "Definitions, references, hover and keyword variants.",
  "Definitions, references and hover.",
];
