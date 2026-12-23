// The colors of a shader's Properties for the editor's color picker. They are in
// the text alone, so a shader that no pass can compile yet has them too.
import type { Color, ColorInformation, ColorPresentation, Range } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import { propertyColors } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { lspSpan } from "./positions";

export function documentColors(document: TextDocument | undefined): ColorInformation[] {
  if (!document || !isShaderFile(document.uri)) return [];
  const file = new SourceFile(document.uri, document.getText());
  return propertyColors(file, parseShaderLab(file)).map(({ start, end, values: [red, green, blue, alpha = 1] }) => {
    const from = file.positionOf(start);
    const to = file.positionOf(end);
    return { range: lspSpan({ ...from, endLine: to.line, endCol: to.col }), color: { red, green, blue, alpha } };
  });
}

/** The color as the property writes it. One written without an alpha keeps none while it is opaque. */
export function colorPresentations(document: TextDocument | undefined, { red, green, blue, alpha }: Color, range: Range): ColorPresentation[] {
  if (!document) return [];
  const opaque = alpha === 1 && document.getText(range).split(",").length === 3;
  const label = `(${(opaque ? [red, green, blue] : [red, green, blue, alpha]).map((part) => Number(part.toFixed(3))).join(", ")})`;
  return [{ label, textEdit: { range, newText: label } }];
}
