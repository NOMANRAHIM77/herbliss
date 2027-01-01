// Asks Oracle for an always-free server every few minutes until one is available.
//   node deploy/free-server.mjs        keep asking for 10 hours
//   node deploy/free-server.mjs 24     keep asking for 24 hours
// This does not change the live shop. docs/HOSTING.md explains how to move it.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { account, oracle } from "./oracle-api.mjs";

const name = "herbliss-free";
const shape = "VM.Standard.A1.Flex";
// Both sizes are free. Oracle can take back a free server that uses under 20% of its memory, so more than 4 GB would be a risk.
const sizes = [
  { ocpus: 2, memoryInGBs: 4 },
  { ocpus: 1, memoryInGBs: 4 },
];
const end = Date.now() + Number(process.argv[2] ?? 10) * 60 * 60 * 1000;
const list = (kind, filter = "") =>
  oracle("GET", `/20160918/${kind}?compartmentId=${account}${filter}`);
const say = (text) => console.log(new Date().toTimeString().slice(0, 5), text);

const servers = (await list("instances")).filter(
  (server) => !server.lifecycleState.startsWith("TERMINAT"),
);
if (servers.some((server) => server.displayName === name)) {
  say("The free server already exists.");
  process.exit(0);
}
const live = servers.find((server) => server.displayName === "herbliss-web");
const subnet = (await list("subnets")).find(
  (item) => item.displayName === "herbliss-web",
);
const [image] = await list(
  "images",
  `&operatingSystem=Canonical%20Ubuntu&operatingSystemVersion=24.04&shape=${shape}&sortBy=TIMECREATED&sortOrder=DESC&limit=1`,
);
if (!live || !subnet || !image)
  throw new Error(
    "The live server, its network or the Ubuntu image is missing.",
  );

let last = "";
for (let attempt = 0; Date.now() < end; attempt++) {
  let wait = 150;
  try {
    const server = await oracle("POST", "/20160918/instances", {
      compartmentId: live.compartmentId,
      availabilityDomain: live.availabilityDomain,
      displayName: name,
      shape,
      shapeConfig: sizes[attempt % sizes.length],
      sourceDetails: {
        sourceType: "image",
        imageId: image.id,
        bootVolumeSizeInGBs: 50,
      },
      createVnicDetails: { subnetId: subnet.id, assignPublicIp: true },
      metadata: {
        ssh_authorized_keys: readFileSync(
          join(homedir(), ".ssh", "herbliss_server.pub"),
          "utf8",
        ).trim(),
        user_data: readFileSync(
          new URL("server/setup.sh", import.meta.url),
        ).toString("base64"),
      },
      instanceOptions: { areLegacyImdsEndpointsDisabled: true },
      freeformTags: { project: "herbliss", plan: "always-free" },
    });
    say(
      `Free server created: ${server.shapeConfig.ocpus} CPU, ${server.shapeConfig.memoryInGBs} GB. Next: docs/HOSTING.md, "Move to another server".`,
    );
    process.exit(0);
  } catch (error) {
    // Full data centres answer 500. Anything else the account can't do won't fix itself.
    if (error.status && error.status !== 429 && error.status < 500) throw error;
    if (error.status === 429) wait = 300;
    if (error.message !== last) say(error.message);
    last = error.message;
  }
  await new Promise((resolve) => setTimeout(resolve, wait * 1000));
}
say("No free server was available. Run this again another day.");
process.exit(2);
