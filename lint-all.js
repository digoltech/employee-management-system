import { execFileSync } from "child_process";
import chalk from "chalk";
import figlet from "figlet";
import ora from "ora";

console.clear();

// Reusable function for running commands with spinner
const runTask = (directory, script, description, successMessage) => {
  const spinner = ora(description).start();
  try {
    execFileSync("bun", ["run", "--cwd", directory, script], { stdio: "inherit" });
    spinner.succeed(chalk.green.bold(successMessage));
  } catch (error) {
    spinner.fail(chalk.red.bold(`❌ ${description} failed.`));
    console.log(chalk.red(`\n🚨 Error: ${error.message}\n`));
    process.exit(1);
  }
};

console.log(chalk.green.bold(figlet.textSync("Running eslint", { font: "Slant" })));

console.log(chalk.green.bold("\n📦 Linting Backend..."));
runTask("backend", "lint", "Linting Backend", "📦 Backend Linting Completed");

console.log(chalk.green.bold("\n👨‍💻 Linting Frontend..."));
runTask("frontend", "lint", "Linting Frontend", "👨‍💻 Frontend Linting Completed");

console.log(chalk.yellow.bold(figlet.textSync("Running prettier", { font: "Slant" })));

console.log(chalk.yellow.bold("\n✨ Formatting Backend..."));
runTask("backend", "format", "Formatting Backend", "✨ Backend Formatting Completed");

console.log(chalk.yellow.bold("\n✨ Formatting Frontend..."));
runTask("frontend", "format", "Formatting Frontend", "✨ Frontend Formatting Completed");

console.log(chalk.green.bold("\n✅ Lint & Format Complete!\n"));
