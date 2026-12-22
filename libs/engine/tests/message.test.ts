import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMessage, message, MESSAGES } from "../src/text/message";

test("a message fills its values in, those with a text of their own in the same language", () => {
  const found = message("sl.expected", { expected: message("sl.shaderName"), found: "'{'" });
  assert.equal(formatMessage(found), "Expected the shader name, found '{'.");
  // Another language orders the values its own way; a key it lacks is shown in English.
  assert.equal(formatMessage(found, { "sl.expected": "{found} 자리에 {expected}이(가) 와야 합니다." }), "'{' 자리에 the shader name이(가) 와야 합니다.");
  assert.equal(formatMessage(message("hlsl.expectedBody")), MESSAGES["hlsl.expectedBody"]);
  assert.equal(formatMessage(message("sl.expectedBlock", { owner: "Pass", found: message("sl.endOfFile") })), "Expected '{' after 'Pass', found the end of the file.");
  // A value is text: braces in it are not read again.
  assert.equal(formatMessage(message("hlsl.unresolved", { name: "{name}" })), "'{name}' is not declared in this unit.");
});
