// The server for AI tools, spoken to as a client does.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { test, type TestContext } from "node:test";
import { COMMANDS } from "../src/commands";
import { serve } from "../src/mcp";
import { BAD, GOOD, smallProject } from "./small-project";
import { testSession } from "./urp-project";

function client(t: TestContext, root: string) {
  const [input, output] = [new PassThrough(), new PassThrough()];
  const ended = serve(testSession(t, root), "1.2.3", input, output);
  const waiting = new Map<unknown, (message: any) => void>();
  const answered: unknown[] = [];
  createInterface({ input: output }).on("line", (line) => {
    const message = JSON.parse(line);
    assert.equal(message.jsonrpc, "2.0");
    answered.push(message.id);
    waiting.get(message.id)?.(message);
  });
  let id = 0;
  const send = (message: object) => input.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const ask = (method: string, params?: object) => new Promise<any>((resolve) => {
    waiting.set(++id, resolve);
    send({ id, method, params });
  });
  const call = async (name: string, args: object) => (await ask("tools/call", { name, arguments: { project: root, ...args } })).result;
  return { input, ended, send, ask, call, answered, waiting };
}

test("a client is told the tools, one for each command, and gets the answers of the commands", async (t) => {
  const root = smallProject(t, { "Good.shader": GOOD, "Bad.shader": BAD });
  const { input, ended, send, ask, call } = client(t, root);
  const { result: hello } = await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.deepEqual([hello.protocolVersion, hello.serverInfo.version, hello.capabilities], ["2025-06-18", "1.2.3", { tools: {} }]);
  assert.notEqual((await ask("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "1999-01-01");
  send({ method: "notifications/initialized" });

  const { result: { tools } } = await ask("tools/list");
  assert.deepEqual(tools.map(({ name }: { name: string }) => name), COMMANDS.map(({ name }) => name));
  const symbol = tools.find(({ name }: { name: string }) => name === "symbol");
  assert.deepEqual([symbol.inputSchema.required, Object.keys(symbol.inputSchema.properties)], [["name"], ["name", "project"]]);

  assert.match((await call("check", { files: ["Assets/Good.shader"] })).content[0].text, /no problems found/);
  assert.match((await call("check", { files: ["Assets/Bad.shader"] })).content[0].text, /HLSL_UNRESOLVED/);
  // The project stays open, and what is written in between is read.
  fs.writeFileSync(path.join(root, "Assets", "Bad.shader"), `${GOOD}\n`);
  assert.match((await call("check", { files: ["Assets/Bad.shader"] })).content[0].text, /no problems found/);
  input.end();
  await ended;
});

test("a wrong call is told what is wrong with it, and the server goes on", async (t) => {
  const root = smallProject(t, {});
  const { input, ended, ask, call, waiting } = client(t, root);
  const missing = await call("symbol", {});
  assert.deepEqual([missing.isError, missing.content[0].text], [true, "symbol needs name"]);
  assert.equal((await call("check", { files: "Assets/A.shader" })).isError, true);
  assert.equal((await ask("tools/call", { name: "nothing" })).error.code, -32602);
  assert.equal((await ask("resources/list")).error.code, -32601);
  const broken = new Promise<any>((resolve) => waiting.set(null, resolve));
  input.write("{ not json\n");
  assert.equal((await broken).error.code, -32700);
  assert.deepEqual((await ask("ping")).result, {});
  input.end();
  await ended;
});

test("a call that is taken back is not answered, and the others are", async (t) => {
  const root = smallProject(t, { "Good.shader": GOOD });
  const { input, ended, send, call, answered } = client(t, root);
  const first = call("status", {});
  void call("check", { files: ["Assets/Good.shader"] });
  const third = call("symbol", { name: "Scaled" });
  send({ method: "notifications/cancelled", params: { requestId: 2 } });
  assert.match((await first).content[0].text, /6000\.7/);
  assert.match((await third).content[0].text, /Scaled/);
  input.end();
  await ended;
  assert.deepEqual(answered, [1, 3]);
});
