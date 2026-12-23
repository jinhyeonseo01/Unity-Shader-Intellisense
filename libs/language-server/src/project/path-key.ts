/** Names a path in a map: Windows does not tell the case of its letters apart. */
export const pathKey = (path: string, platform: NodeJS.Platform = process.platform): string => platform === "win32" ? path.toLowerCase() : path;
