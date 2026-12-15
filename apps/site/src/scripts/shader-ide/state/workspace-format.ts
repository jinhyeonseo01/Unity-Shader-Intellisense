// The format of the workspaces the stores keep, and the steps that bring a
// workspace of an older format up to the current one.
//
// Workspaces are what users wrote and cannot make again, so a change to how
// they are stored never drops them: it adds a step here. A store runs the
// steps once, when it opens data of an older format, and saves the result in
// the current format (workspace-store.ts); from then on only the current
// format is read. A workspace no step can bring up is backed up, never
// dropped.
//
// Format 3 is what the site stored when the steps began (v1.1.0). Data of an
// older format is not migrated.
//
// Steps are frozen once released: each spells out the format it reads instead
// of importing today's constants, which later formats may change.

/** One workspace as stored: its settings, with its files under `files`. */
export type WorkspaceRecord = { [field: string]: unknown; files: unknown[] };

type FormatStep = (workspace: WorkspaceRecord) => WorkspaceRecord;

const FIRST_FORMAT = 3;

// FORMAT_STEPS[i] turns a workspace of format FIRST_FORMAT + i into the next format.
const FORMAT_STEPS: readonly FormatStep[] = [
  // 3 → 4: a workspace file's id became its path (`virtual:Assets/a.hlsl` → `Assets/a.hlsl`).
  (workspace) => {
    const { lastOpenFileId } = workspace;
    return typeof lastOpenFileId === "string" && lastOpenFileId.startsWith("virtual:")
      ? { ...workspace, lastOpenFileId: lastOpenFileId.slice("virtual:".length) }
      : workspace;
  },
];

/** The format the stores write. Adding a step raises it. */
export const WORKSPACE_FORMAT_VERSION = FIRST_FORMAT + FORMAT_STEPS.length;

/** Whether data of `format` can be read: the current format, or one the steps bring up. */
export function isReadableWorkspaceFormat(format: unknown): format is number {
  return typeof format === "number"
    && Number.isInteger(format)
    && format >= FIRST_FORMAT
    && format <= WORKSPACE_FORMAT_VERSION;
}

/**
 * `workspace`, of `format`, in the current format: every step from `format`
 * up, in order. Null when a step fails; the caller backs the workspace up.
 */
export function migrateWorkspace(format: number, workspace: WorkspaceRecord): WorkspaceRecord | null {
  if (!isReadableWorkspaceFormat(format)) return null;
  try {
    let current = workspace;
    for (let version = format; version < WORKSPACE_FORMAT_VERSION; version += 1) {
      current = FORMAT_STEPS[version - FIRST_FORMAT](current);
    }
    return current;
  } catch {
    return null;
  }
}
