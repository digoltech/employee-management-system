import { execFileSync } from "node:child_process";

const repo = "digoltech/employee-management-system";
const groups = {
  "1d76db": ["bug", "feature", "documentation", "refactor", "testing"],
  b60205: [
    "priority: critical",
    "priority: high",
    "priority: medium",
    "priority: low",
  ],
  "0e8a16": ["beginner", "intermediate", "advanced"],
  "5319e7": ["frontend", "backend", "database", "mobile", "devops"],
  fbca04: ["good first issue", "help wanted", "blocked", "needs review"],
};

const apply = process.argv[2] === "--apply";
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });
const existing = apply
  ? JSON.parse(
      gh("label", "list", "--repo", repo, "--limit", "1000", "--json", "name"),
    ).map(({ name }) => name.toLowerCase())
  : [];
for (const [color, labels] of Object.entries(groups)) {
  for (const label of labels) {
    if (existing.includes(label)) continue;
    console.log(repo, label, color);
    if (apply) gh("label", "create", label, "--color", color, "--repo", repo);
  }
}
