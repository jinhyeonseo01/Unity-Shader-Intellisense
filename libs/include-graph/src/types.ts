export type ReferenceGraphFileLanguage = "hlsl" | "shaderlab";

export type ReferenceGraphFileEntry = {
  fileId: string;
  fileKey: string;
  displayPath: string;
  language: ReferenceGraphFileLanguage;
  // A file of the user's own (`Assets/...`), laid over the package graph.
  workspace?: boolean;
  // An include that found no file, as an entry of its own: what to tell about it.
  missing?: string;
};

// Where an include directive is (1-based lines): the graph keeps each include's lines.
export type ReferenceGraphRangePoint = {
  line: number;
  col: number;
};

export type ReferenceGraphRange = {
  start: ReferenceGraphRangePoint;
  end: ReferenceGraphRangePoint;
};

export type ReferenceGraphIncludeEdge = {
  sourceFileId?: string;
  fileId?: string;
  target: string;
  // Kind and context come with Index v6 rows; the workspace's own edges may lack them.
  kind?: "include" | "include_with_pragmas";
  languageContext?: "hlsl" | "embedded-hlsl" | "shaderlab";
  range?: ReferenceGraphRange;
  // The include is not compiled in the pass the graph is of: what to tell about it.
  inactive?: string;
};

export type ReferenceGraphManifest = {
  files: ReferenceGraphFileEntry[];
  includeGraph: ReferenceGraphIncludeEdge[];
};
