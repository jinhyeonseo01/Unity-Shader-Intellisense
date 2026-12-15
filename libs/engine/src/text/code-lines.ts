// Source lines with comments and string literals blanked (columns kept), for
// line-based scans that must not match inside comments or strings.
export function codeLines(text: string): string[] {
  let inBlock = false;
  return text.split(/\r?\n/).map((line) => {
    let out = "";
    for (let i = 0; i < line.length; i += 1) {
      if (inBlock) {
        if (line.startsWith("*/", i)) { inBlock = false; out += "  "; i += 1; } else out += " ";
      } else if (line.startsWith("/*", i)) { inBlock = true; out += "  "; i += 1; }
      else if (line.startsWith("//", i)) { out += " ".repeat(line.length - i); break; }
      else if (line[i] === '"') {
        const end = line.indexOf('"', i + 1);
        const stop = end < 0 ? line.length : end + 1;
        out += " ".repeat(stop - i);
        i = stop - 1;
      } else out += line[i];
    }
    return out;
  });
}
