import fs from "node:fs";
import path from "node:path";

import loadAppConfig from "../app.config.js";

type AppConfig = (ctx: { config: Record<string, unknown> }) => { owner?: string };

const root = path.resolve(__dirname, "..");
const appConfig: AppConfig = loadAppConfig;
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8")) as { expo: Record<string, unknown> };

describe("app config owner", () => {
  const saved = process.env.EXPO_OWNER;
  afterEach(() => {
    if (saved === undefined) delete process.env.EXPO_OWNER;
    else process.env.EXPO_OWNER = saved;
  });

  it("reads the owner from the environment", () => {
    process.env.EXPO_OWNER = "fake-org";
    expect(appConfig({ config: { ...appJson.expo } }).owner).toBe("fake-org");
  });

  it("leaves the owner out when EXPO_OWNER is absent", () => {
    delete process.env.EXPO_OWNER;
    expect(appConfig({ config: { ...appJson.expo } })).not.toHaveProperty("owner");
  });

  it("keeps no owner in app.json", () => {
    expect(appJson.expo).not.toHaveProperty("owner");
  });
});
