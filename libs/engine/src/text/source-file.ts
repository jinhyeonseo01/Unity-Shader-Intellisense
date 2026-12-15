// Source text with fast offset <-> position conversion.
// Offsets are 0-based UTF-16 indices; lines and columns are 1-based (Monaco style).

export type Position = { line: number; col: number };

export class SourceFile {
  readonly fileId: string;
  readonly text: string;
  private readonly lineStarts: number[];

  constructor(fileId: string, text: string) {
    this.fileId = fileId;
    this.text = text.replace(/\r\n?/g, "\n");
    const starts = [0];
    for (let i = 0; i < this.text.length; i += 1) {
      if (this.text.charCodeAt(i) === 10) starts.push(i + 1);
    }
    this.lineStarts = starts;
  }

  get lineCount(): number {
    return this.lineStarts.length;
  }

  lineOf(offset: number): number {
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  }

  positionOf(offset: number): Position {
    const line = this.lineOf(offset);
    return { line, col: offset - this.lineStarts[line - 1] + 1 };
  }

  offsetOf(position: Position): number {
    const lineIndex = Math.min(Math.max(position.line, 1), this.lineStarts.length) - 1;
    return Math.min(this.lineStarts[lineIndex] + Math.max(position.col, 1) - 1, this.text.length);
  }

  lineStartOffset(line: number): number {
    return this.lineStarts[Math.min(Math.max(line, 1), this.lineStarts.length) - 1];
  }

  lineText(line: number): string {
    const start = this.lineStartOffset(line);
    const next = line < this.lineStarts.length ? this.lineStarts[line] - 1 : this.text.length;
    return this.text.slice(start, next);
  }
}
