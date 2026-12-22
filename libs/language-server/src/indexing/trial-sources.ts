// The sources a worker analyzes a project's shaders from when it tries what is
// not in the index: an include that is being typed, or other keywords.
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, ProjectFiles } from "../project/project-files";
import type { UnityProject } from "../protocol";

/**
 * The sources and preprocessed prefixes of a project's trials. The next one
 * reads nearly the same text, where only the part after the package headers
 * has to be analyzed again.
 */
export class TrialSources {
  readonly project: UnityProject;
  readonly files: ProjectFiles;
  readonly analyzer: WorkspaceAnalyzer;
  private readonly texts = new Map<string, string>();
  private readonly changed: (fileId: string) => void;

  /** `yieldAnalysis`: lets other work go first; `changed`: a file's text is not what earlier trials read. */
  constructor(project: UnityProject, platform: NodeJS.Platform, { yieldAnalysis, changed = () => undefined }: {
    yieldAnalysis?: () => Promise<void>; changed?: (fileId: string) => void;
  } = {}) {
    this.project = project;
    this.changed = changed;
    this.files = new ProjectFiles(project, platform);
    const host = diskProjectHost(this.files);
    this.analyzer = new WorkspaceAnalyzer({
      editorVersion: project.editorVersion ?? undefined,
      exists: (id) => this.texts.has(id) || host.exists(id),
      fetchSource: host.fetchSource,
      yieldAnalysis: yieldAnalysis ?? host.yieldAnalysis,
      maxRounds: Infinity,
    });
  }

  set(fileId: string, text: string): void {
    if (this.texts.get(fileId) === text) return;
    this.texts.set(fileId, text);
    this.analyzer.setDocument(fileId, text);
    this.changed(fileId);
  }

  /** Read the documents as they are open now; a trial that was cancelled can have left its edit. */
  open(documents: ReadonlyMap<string, string>): void {
    for (const [id, text] of documents) this.set(id, text);
    for (const id of this.texts.keys()) {
      if (documents.has(id)) continue;
      this.texts.delete(id);
      this.analyzer.removeDocument(id);
      this.changed(id);
    }
  }

  diskChanged(fileId: string): void {
    if (this.texts.has(fileId)) return;
    this.analyzer.removeDocument(fileId);
    this.changed(fileId);
  }
}
