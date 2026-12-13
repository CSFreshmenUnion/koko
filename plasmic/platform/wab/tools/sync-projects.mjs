// Exports local Studio projects as readable JSON and records changes in Git.
//
//   node tools/sync-projects.mjs            export once
//   node tools/sync-projects.mjs --watch    export every 30s
//
// PLASMIC_DATA_DIR   target Git repository (default: ../../../karno-plasmic-data)
// PLASMIC_USER       owner of the projects to export (default: user@example.com)
// Commits are pushed only when the repository has an "origin" remote.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(
  process.env.PLASMIC_DATA_DIR ||
    path.join(here, "../../../../karno-plasmic-data"),
);
const owner = process.env.PLASMIC_USER || "user@example.com";

const sql = `
select coalesce(json_agg(t), '[]') from (
  select p.id, p.name, r.revision, r.data
  from project p
  join "user" u on u.id = p."createdById"
  join lateral (
    select revision, data from project_revision
    where "projectId" = p.id and "branchId" is null and "deletedAt" is null
    order by revision desc limit 1
  ) r on true
  where p."deletedAt" is null and u.email = :'owner'
  order by p.id
) t;`;

function query() {
  const out = execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "kurimogoplasmicstudio-plasmic-db-1",
      "psql",
      "-U",
      "wab",
      "-d",
      "wab",
      "-tA",
      "-v",
      `owner=${owner}`,
    ],
    { input: sql, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

const git = (...args) =>
  execFileSync("git", ["-C", dataDir, ...args], { encoding: "utf8" }).trim();

/** Sorted keys keep diffs limited to real changes. */
function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

function sync() {
  mkdirSync(path.join(dataDir, "projects"), { recursive: true });
  if (!existsSync(path.join(dataDir, ".git"))) {
    git("init", "-b", "main");
  }
  for (const project of query()) {
    // [[id, bundle]] is the format the Studio admin "import project" accepts.
    const content =
      JSON.stringify(
        [[project.id, sortKeys(JSON.parse(project.data))]],
        null,
        2,
      ) + "\n";
    const file = path.join(dataDir, "projects", `${project.id}.json`);
    if (!existsSync(file) || readFileSync(file, "utf8") !== content) {
      writeFileSync(file, content);
    }
    const meta = `# ${project.name}\n\nrevision: ${project.revision}\n`;
    writeFileSync(path.join(dataDir, "projects", `${project.id}.md`), meta);
  }
  git("add", "projects");
  if (git("status", "--porcelain", "projects")) {
    git("commit", "-m", `Update projects ${new Date().toISOString()}`);
    console.log("committed", new Date().toLocaleTimeString());
  }
  if (git("remote").split("\n").includes("origin")) {
    git("push", "-u", "origin", "main");
  }
}

function run() {
  try {
    sync();
  } catch (error) {
    console.error(error.stderr?.toString() || error.message);
    if (!process.argv.includes("--watch")) {
      process.exitCode = 1;
    }
  }
}

run();
if (process.argv.includes("--watch")) {
  setInterval(run, 30_000);
}
