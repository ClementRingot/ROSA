// deploy/btp-npm/deploy-xsuaa.sh, run against a fake `cf` that records its
// calls: checks the command sequence, the generated redirect URI, and that a
// second run updates the service and keeps the existing DCR secret.

import { mkdtempSync, copyFileSync, writeFileSync, readFileSync, chmodSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const FAKE_CF = `#!/usr/bin/env bash
state="$FAKE_CF_STATE"
echo "$*" >> "$state/calls.log"
case "$1" in
  app)  printf 'name:              rosa\\nroutes:            rosa.cfapps.eu10.hana.ondemand.com, alt.example.com\\n' ;;
  service) [ -f "$state/service" ] || exit 1 ;;
  create-service|update-service)
    while [ $# -gt 0 ]; do [ "$1" = "-c" ] && cp "$2" "$state/security.json"; shift; done
    touch "$state/service" ;;
  env)  printf 'User-Provided:\\n'; [ -f "$state/secret" ] && printf 'DCR_SIGNING_SECRET: x\\n'; true ;;
  set-env) touch "$state/secret" ;;
esac
exit 0
`;

describe.skipIf(process.platform === "win32")("deploy-xsuaa.sh", () => {
  it("creates, binds and starts on the first run, then updates without rotating the secret", () => {
    const dir = mkdtempSync(join(tmpdir(), "rosa-deploy-xsuaa-"));
    try {
      const wrapper = new URL("../deploy/btp-npm/", import.meta.url);
      copyFileSync(new URL("deploy-xsuaa.sh", wrapper), join(dir, "deploy-xsuaa.sh"));
      copyFileSync(new URL("xs-security.json", wrapper), join(dir, "xs-security.json"));
      const original = readFileSync(join(dir, "xs-security.json"), "utf8");
      writeFileSync(join(dir, "cf"), FAKE_CF);
      chmodSync(join(dir, "cf"), 0o755);

      const run = (env = {}) => {
        rmSync(join(dir, "calls.log"), { force: true });
        execFileSync("bash", [join(dir, "deploy-xsuaa.sh")], {
          env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FAKE_CF_STATE: dir, ...env },
          stdio: "pipe",
        });
        return readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n");
      };

      const first = run();
      expect(first).toEqual([
        "push rosa --no-start",
        "app rosa",
        "service rosa-xsuaa",
        expect.stringMatching(/^create-service xsuaa application rosa-xsuaa -c .+ --wait$/),
        "bind-service rosa rosa-xsuaa --wait",
        "env rosa",
        expect.stringMatching(/^set-env rosa DCR_SIGNING_SECRET \S{40,}$/),
        "start rosa",
      ]);
      const security = JSON.parse(readFileSync(join(dir, "security.json"), "utf8"));
      expect(security["oauth2-configuration"]["redirect-uris"]).toEqual([
        "https://rosa.cfapps.eu10.hana.ondemand.com/oauth/callback",
      ]);
      expect(security.xsappname).toBe(JSON.parse(original).xsappname);
      // The checked-in file is never modified.
      expect(readFileSync(join(dir, "xs-security.json"), "utf8")).toBe(original);

      const second = run({ PUBLIC_URL: "https://rosa.company.com/" });
      expect(second).toContain("service rosa-xsuaa");
      expect(second.some((c) => c.startsWith("update-service rosa-xsuaa -c "))).toBe(true);
      expect(second.some((c) => c.startsWith("create-service"))).toBe(false);
      expect(second.some((c) => c.startsWith("set-env"))).toBe(false);
      expect(second).not.toContain("app rosa");
      expect(JSON.parse(readFileSync(join(dir, "security.json"), "utf8"))["oauth2-configuration"]["redirect-uris"]).toEqual([
        "https://rosa.company.com/oauth/callback",
      ]);
      expect(existsSync(join(dir, "secret"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
