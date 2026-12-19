const { execSync } = require("node:child_process");
const lint = ["bun run --cwd backend lint", "bun run --cwd frontend lint"];
const verify = ["bun run check:push", "bun run build"];
for (const command of process.argv.includes("--lint")
  ? lint
  : [...lint, ...verify]) {
  console.log(command);
  try {
    execSync(command, { stdio: "inherit" });
  } catch {
    process.exitCode = 1;
  }
}
