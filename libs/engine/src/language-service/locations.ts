/** Where an answer points: a 1-based start and a length on that line. */
export type FileLocation = { fileId: string; line: number; col: number; length: number };
export type FileSpan = { fileId: string; line: number; col: number; endLine: number; endCol: number };
