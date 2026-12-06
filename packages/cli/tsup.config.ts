import { defineConfig } from "tsup";

// The SDK is bundled in, so the published CLI has no workspace dependency.
export default defineConfig({
	entry: ["src/index.ts"],
	format: ["esm"],
	target: "node20",
	clean: true,
	noExternal: ["@crafter/wallbit"],
	banner: { js: "#!/usr/bin/env node" },
});
