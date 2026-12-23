import "../_lib/ts-register.mjs";

// The library finds its own dependencies when Node reads its sources in place.
await import("./fixtures/check-include-graph-model.fixture.ts");
