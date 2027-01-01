// Small signed client for Oracle Cloud. It uses the key in ~/.oci on this PC; nothing secret is stored here.
import { createHash, createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const config = Object.fromEntries(
  Array.from(
    readFileSync(join(homedir(), ".oci", "config"), "utf8").matchAll(
      /^(\w+)\s*=\s*(.+?)\s*$/gm,
    ),
    ([, name, value]) => [name, value],
  ),
);
const host = `iaas.${config.region}.oraclecloud.com`;

/** Try again when the connection drops. A received answer is never repeated. */
export async function retry(request) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (attempt === 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

/** Call Oracle's networking and server API. Throws with Oracle's own message. */
export async function oracle(method, path, body) {
  const date = new Date().toUTCString();
  const data = body && JSON.stringify(body);
  const signed = [
    ["x-date", date],
    ["(request-target)", `${method.toLowerCase()} ${path}`],
    ["host", host],
  ];
  const headers = { "x-date": date };
  if (data) {
    headers["content-type"] = "application/json";
    headers["x-content-sha256"] = createHash("sha256")
      .update(data)
      .digest("base64");
    signed.push(
      ["content-length", Buffer.byteLength(data)],
      ["content-type", headers["content-type"]],
      ["x-content-sha256", headers["x-content-sha256"]],
    );
  }
  const signature = createSign("RSA-SHA256")
    .update(signed.map(([name, value]) => `${name}: ${value}`).join("\n"))
    .sign(readFileSync(config.key_file, "utf8"), "base64");
  const keyId = `${config.tenancy}/${config.user}/${config.fingerprint}`;
  headers.authorization = `Signature version="1",keyId="${keyId}",algorithm="rsa-sha256",headers="${signed.map(([name]) => name).join(" ")}",signature="${signature}"`;

  const response = await retry(() =>
    fetch(`https://${host}${path}`, { method, headers, body: data }),
  );
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw Object.assign(
      new Error(
        `Oracle answered ${response.status}: ${result?.message ?? "no details"}`,
      ),
      { status: response.status },
    );
  return result;
}

export const account = encodeURIComponent(config.tenancy);

/**
 * Only one PC may reach the server by SSH. Internet providers change a PC's
 * address often, so this replaces the old address with the current one.
 */
export async function allowThisPc() {
  const address = await retry(() =>
    fetch("https://checkip.amazonaws.com")
      .then((response) => response.text())
      .then((text) => text.trim()),
  );
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(address))
    throw new Error("Could not find this PC's internet address.");
  const networks = await oracle(
    "GET",
    `/20160918/vcns?compartmentId=${account}`,
  );
  const network = networks.find(
    (item) => item.displayName === "herbliss-network",
  );
  if (!network)
    throw new Error("The herbliss-network was not found in Oracle.");
  const path = `/20160918/securityLists/${network.defaultSecurityListId}`;
  const list = await oracle("GET", path);
  await oracle("PUT", path, {
    egressSecurityRules: list.egressSecurityRules,
    ingressSecurityRules: [
      ...list.ingressSecurityRules.filter(
        (rule) => rule.tcpOptions?.destinationPortRange?.min !== 22,
      ),
      {
        protocol: "6",
        source: `${address}/32`,
        description: "SSH from the PC that publishes the shop",
        tcpOptions: { destinationPortRange: { min: 22, max: 22 } },
      },
    ],
  });
}
