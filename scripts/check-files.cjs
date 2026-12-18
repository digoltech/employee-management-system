const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const files = process.argv.slice(2);
if (files[0] === "--diff") {
  const base = files[1];
  if (!/^[a-f0-9]{40}$/.test(base)) throw Error("Expected a Git base SHA");
  files.splice(
    0,
    2,
    ...execFileSync(
      "git",
      ["diff", "--name-only", "-z", "--diff-filter=ACMRT", base + "...HEAD"],
      { encoding: "utf8" },
    )
      .split("\0")
      .filter(Boolean),
  );
}

const tools = files.filter((file) =>
  /^(?:scripts\/[^/]+|commitlint\.[^/]+)\.[cm]?js$/.test(
    path.relative(".", file).replaceAll("\\", "/"),
  ),
);
if (tools.length) {
  for (const file of tools)
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
  execFileSync(
    process.execPath,
    ["node_modules/prettier/bin/prettier.cjs", "--check", "--", ...tools],
    { stdio: "inherit" },
  );
}

for (const dir of ["frontend", "backend"]) {
  const relative = files
    .map((file) => path.relative(dir, file).replaceAll("\\", "/"))
    .filter(
      (file) => !file.startsWith("../") && /\.(?:[cm]?[jt]sx?)$/.test(file),
    )
    .filter(
      (file) =>
        !file.startsWith(".kilo/") &&
        fs.statSync(path.join(dir, file)).isFile(),
    );
  if (!relative.length) continue;
  for (const [tool, args] of [
    ["eslint", ["--max-warnings=0"]],
    ["prettier", ["--check"]],
  ]) {
    const manifest = require.resolve(tool + "/package.json", {
      paths: [path.resolve(dir)],
    });
    const bin = require(manifest).bin;
    const cli = path.resolve(
      path.dirname(manifest),
      typeof bin === "string" ? bin : bin[tool],
    );
    for (let i = 0; i < relative.length; i += 40) {
      execFileSync(
        process.execPath,
        [cli, ...args, "--", ...relative.slice(i, i + 40)],
        { cwd: dir, stdio: "inherit" },
      );
    }
  }
}
