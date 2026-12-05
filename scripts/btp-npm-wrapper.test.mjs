// Drift guard for the self-contained npm deployment wrapper (deploy/btp-npm).
// The wrapper ships its own xs-security.json so it can be copied without the
// repo; it must stay identical to the root one except for the redirect URI,
// which is deployment-specific.

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), "utf8"));

it("wrapper xs-security.json matches the root one except for the redirect URI", () => {
  const root = read("xs-security.json");
  const wrapper = read("deploy/btp-npm/xs-security.json");
  const strip = (cfg) => ({
    ...cfg,
    "oauth2-configuration": { ...cfg["oauth2-configuration"], "redirect-uris": undefined },
  });
  expect(strip(wrapper)).toEqual(strip(root));

  const uris = wrapper["oauth2-configuration"]["redirect-uris"];
  expect(uris).toHaveLength(1);
  expect(uris[0]).toMatch(/^https:\/\/[^*]+\/oauth\/callback$/);
});

it("wrapper pins the current package version", () => {
  const pkg = read("package.json");
  const wrapper = read("deploy/btp-npm/package.json");
  expect(wrapper.dependencies[pkg.name]).toBe(pkg.version);
});
