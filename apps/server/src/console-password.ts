// `pnpm console:password`: makes the secrets for the signed-in console (DC6).
// Prints a new random password (shown once, here only: save it in your password manager or let the
// browser save it at first sign-in), its scrypt hash and a session key, plus the `fly secrets set`
// line. Nothing is written to disk.
import { randomBytes } from "node:crypto";
import { generatePassword, hashPassword } from "./console-access.ts";

const password = process.argv[2] === "--from-stdin" ? (await readStdin()).trim() : generatePassword();
const hash = hashPassword(password);
const sessionKey = randomBytes(32).toString("base64url");

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

if (process.argv.includes("--secrets-only")) {
  // For piping into `fly secrets import` (one NAME=value per line). The password itself is not printed.
  process.stdout.write(`CONSOLE_PASSWORD_HASH=${hash}\nCONSOLE_SESSION_KEY=${sessionKey}\n`);
} else {
  process.stdout.write(
    [
      `Password (shown once): ${password}`,
      "",
      "Set the secrets on Fly (restarts the app):",
      `  fly secrets set -a dry-water-8759 'CONSOLE_PASSWORD_HASH=${hash}' 'CONSOLE_SESSION_KEY=${sessionKey}'`,
      "",
    ].join("\n"),
  );
}
