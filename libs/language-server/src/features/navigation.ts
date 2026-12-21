// Go to definition and go to declaration.
import type { Location, Position } from "vscode-languageserver/node";
import type { DocumentContext } from "../project/project-analyses";
import { enginePosition, lspLocations } from "./positions";

/** The definition the name uses under the document's profile: the overload a call picked, the `#define` in effect. */
export async function definition(context: DocumentContext, position: Position, current?: () => boolean): Promise<Location[]> {
  return lspLocations(context.files, await context.service.definition(context.fileId, enginePosition(position), context.profile, current));
}

/** Every declaration of the name, in the branches the profile skips too, and every overload. */
export async function declaration(context: DocumentContext, position: Position, current?: () => boolean): Promise<Location[]> {
  return lspLocations(context.files, await context.service.declarations(context.fileId, enginePosition(position), context.profile, current));
}
