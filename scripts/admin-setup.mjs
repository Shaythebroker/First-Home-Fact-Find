#!/usr/bin/env node
// Run privately on your own machine. Never paste the generated secrets into chat.
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { hashPassword, base32 } from "../src/lib/admin/crypto.ts";
if (!stdin.isTTY) throw new Error("Run this interactively in your terminal.");
const rl = createInterface({ input: stdin, output: stdout });
const username = (await rl.question("Admin username: ")).trim();
rl.close();
if (!/^[A-Za-z0-9@._+-]{3,150}$/.test(username))
  throw new Error("Use 3–150 letters, numbers or @._+- for the username.");
function hidden(prompt) {
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = () => {
      stdin.off("data", read);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    function read(chunk) {
      for (const char of chunk) {
        if (char === "\u0003") {
          finish();
          reject(new Error("Cancelled"));
          return;
        }
        if (char === "\r" || char === "\n") {
          finish();
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= " ") value += char;
      }
    }
    stdin.on("data", read);
  });
}
const password = await hidden("Password (14+ characters; typing is hidden): ");
if (password.length < 14 || password.length > 256)
  throw new Error("Use a password of 14–256 characters.");
if (password !== (await hidden("Confirm password: "))) throw new Error("Passwords do not match.");
const hash = await hashPassword(password),
  totp = base32(randomBytes(20)),
  key = randomBytes(32).toString("hex");
const output = new URL("../.env.admin.setup", import.meta.url);
await writeFile(
  output,
  `# PRIVATE — copy these values into Vercel Production, then redeploy.\n# This file is ignored by Git. Do not commit or share it.\nADMIN_USERNAME=${username}\nADMIN_PASSWORD_HASH=${hash}\nADMIN_TOTP_SECRET=${totp}\nADMIN_ENCRYPTION_KEY=${key}\nADMIN_ORIGIN=https://firsthomeclarity.com.au\n\n# Add an authenticator entry manually: First Home Clarity / ${username}\n# Setup key: use ADMIN_TOTP_SECRET above. Time based, SHA1, 6 digits, 30 seconds.\n# Keep a private backup of the setup key and encryption key.\n# Password changes need only a new ADMIN_PASSWORD_HASH; preserve the encryption key.\n`,
  { mode: 0o600, flag: "wx" },
);
console.log(
  "Created .env.admin.setup (private permissions). Open it locally, add the authenticator entry, and copy each variable into Vercel Production. Your password is not saved.",
);
