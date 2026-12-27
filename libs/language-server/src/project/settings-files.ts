// The text-serialized files of a Unity project that its rendering settings are
// in, each read once, with what a running editor has in memory before them.
import fs from "node:fs";
import path from "node:path";
import type { RenderingNotice } from "../protocol";
import { readText } from "./files";
import type { UnityEnvironment } from "./unity-bridge";
import { isMap, metaGuid, parseUnityYaml, type UnityObject, type YamlValue } from "./unity-yaml";

// A file the environment needs and cannot be read; the project then gets a preset.
export class Unreadable extends Error {
  readonly notice: RenderingNotice;

  constructor(notice: RenderingNotice) {
    super(`${notice.reason}: ${notice.file}`);
    this.notice = notice;
  }
}

export type ReferencedAsset = { file: string; objects: UnityObject[] };

export class ProjectReader {
  readonly root: string;
  /** The files read, as absolute paths. */
  readonly files: string[] = [];
  /** What the editor has in memory, which goes before the files. */
  readonly unity: UnityEnvironment | null;
  // Each file is read once: levels can share assets.
  private readonly read = new Map<string, UnityObject[] | null | "binary">();
  private guids: Map<string, string> | undefined;

  constructor(root: string, unity: UnityEnvironment | null = null) {
    this.root = root;
    this.unity = unity;
  }

  /** The objects of a file of the project, or null when it is missing. */
  objects(relative: string): UnityObject[] | null {
    // The editor tells of a file as a whole.
    const inMemory = this.unity?.assets.find((asset) => path.relative(asset.path, relative) === "");
    if (inMemory) return inMemory.objects;
    const file = path.join(this.root, relative);
    if (!this.read.has(file)) {
      this.files.push(file);
      const text = readText(file);
      this.read.set(file, text === null ? null : parseUnityYaml(text) ?? "binary");
    }
    const objects = this.read.get(file);
    if (objects === "binary") throw new Unreadable({ reason: "binary", file: relative.replaceAll("\\", "/") });
    return objects ?? null;
  }

  /**
   * The objects of the asset a reference (`{fileID, guid, type}`) names; null
   * for no reference, and for an asset that is not there unless `required`.
   */
  referenced(reference: YamlValue | undefined, from: string, required = true): ReferencedAsset | null {
    const guid = isMap(reference) && typeof reference.guid === "string" && reference.fileID !== "0" ? reference.guid : null;
    if (!guid) return null;
    const file = this.assetPath(guid);
    const objects = file ? this.objects(file) : null;
    if (file && objects) return { file: file.replaceAll("\\", "/"), objects };
    if (required) throw new Unreadable({ reason: "missing", file: from });
    return null;
  }

  // Assets are found by GUID in the .meta files beside them, in Assets/ and
  // in the project's own packages. Unity skips hidden folders and folders
  // whose name ends in "~"; so does this.
  private assetPath(guid: string): string | null {
    const inMemory = this.unity?.assets.find((asset) => asset.guid === guid);
    if (inMemory) return inMemory.path;
    if (!this.guids) {
      const guids = new Map<string, string>();
      const walk = (folder: string) => {
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(path.join(this.root, folder), { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const child = path.join(folder, entry.name);
          if (entry.isDirectory() && !entry.name.startsWith(".") && !entry.name.endsWith("~")) walk(child);
          else if (entry.isFile() && entry.name.endsWith(".asset.meta")) {
            const found = metaGuid(readText(path.join(this.root, child)) ?? "");
            if (found) guids.set(found, child.slice(0, -".meta".length));
          }
        }
      };
      walk("Assets");
      walk("Packages");
      this.guids = guids;
    }
    return this.guids.get(guid) ?? null;
  }
}
