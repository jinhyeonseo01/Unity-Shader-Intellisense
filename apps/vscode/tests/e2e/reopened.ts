// The tests of the windows run.mjs opens as a user would.
import { runRegisteredTests } from "./harness";
import "./folders.test";
import "./reopened.test";

export function run(): Promise<void> {
  return runRegisteredTests();
}
