// Puts the code in this folder live on https://theherbliss.com.
//   node deploy/publish.mjs         build on the server, then switch to the new version
//   node deploy/publish.mjs --back  return to the version that was live before
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowThisPc, retry } from "./oracle-api.mjs";

const site = "https://theherbliss.com";
const root = fileURLToPath(new URL("..", import.meta.url));
const release = readFileSync(new URL("server/release.sh", import.meta.url));
const secret = (name) => join(homedir(), ".ssh", name);
const ssh = [
  ...["-i", secret("herbliss_server"), "-o", "BatchMode=yes"],
  ...["-o", "ConnectTimeout=8", "-o", "ServerAliveInterval=15"],
  ...["-o", "StrictHostKeyChecking=yes"],
  ...["-o", `UserKnownHostsFile="${secret("herbliss_known_hosts")}"`],
  "ubuntu@193.123.83.236",
];

/** Run a command on the server, with optional input. Returns whether it worked. */
function server(command, input = "") {
  return (
    spawnSync("ssh", [...ssh, command], {
      input,
      stdio: ["pipe", "inherit", "inherit"],
    }).status === 0
  );
}

function stop(message) {
  console.error(message);
  process.exit(1);
}

async function connect() {
  const reach = () =>
    spawnSync("ssh", [...ssh, "true"], { stdio: "ignore" }).status === 0;
  if (reach()) return;
  console.log("Allowing this PC's current internet address in Oracle…");
  await allowThisPc();
  for (let attempt = 0; attempt < 5; attempt++) if (reach()) return;
  stop("The server can't be reached. The shop itself may still be fine.");
}

/** Send every project file except the ignored ones, such as .env. */
function upload(folder) {
  const list = spawnSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, maxBuffer: 64 * 1024 * 1024 },
  );
  if (list.status !== 0) stop("Git could not list the project files.");
  const files = list.stdout
    .toString()
    .split("\0")
    .filter((file) => file && existsSync(join(root, file)));
  console.log(`Uploading ${files.length} files…`);
  const pack = spawn("tar", ["-czf", "-", "--null", "-T", "-"], {
    cwd: root,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const send = spawn(
    "ssh",
    [
      ...ssh,
      `sudo -u herbliss mkdir ${folder} && sudo -u herbliss tar -xzf - -C ${folder}`,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  // A lost connection is reported by the exit code below.
  send.stdin.on("error", () => {});
  pack.stdout.pipe(send.stdin);
  pack.stdin.end(files.join("\0"));
  const done = (child) =>
    new Promise((resolve) => child.on("close", (code) => resolve(code === 0)));
  return Promise.all([done(pack), done(send)]).then((all) =>
    all.every(Boolean),
  );
}

await connect();
if (process.argv.includes("--back")) {
  if (!server("sudo bash -s -- back", release)) process.exit(1);
} else {
  const name = new Date()
    .toISOString()
    .replace(/\D/g, "")
    .replace(/^(\d{8})(\d{6}).*/, "$1-$2");
  if (!(await upload(`/srv/herbliss/releases/${name}`)))
    stop("The upload failed. The live shop was not changed.");
  console.log("Building on the server. This takes a few minutes…");
  if (!server(`sudo bash -s -- build ${name}`, release)) process.exit(1);
  if (!server(`sudo bash -s -- switch ${name}`, release)) process.exit(1);
}
const health = await retry(() =>
  fetch(site + "/api/health", { cache: "no-store" }),
);
console.log(
  health.ok ? `${site} is working.` : `${site} answered ${health.status}.`,
);
process.exit(health.ok ? 0 : 1);
