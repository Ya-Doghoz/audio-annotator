#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is missing. In Termux run: pkg install nodejs-lts npm" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "npm is missing. In Termux run: pkg install npm" >&2
  exit 1
fi

node --input-type=module -e '
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error("Node.js 22.13.0 or newer is required. Current version: " + process.versions.node);
  process.exit(1);
}
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE termux_check (ok INTEGER NOT NULL); INSERT INTO termux_check VALUES (1)");
if (db.prepare("SELECT ok FROM termux_check").get().ok !== 1) process.exit(1);
db.close();
console.log("Node.js " + process.versions.node + " and built-in SQLite are ready.");
'
echo "npm $(npm --version) is available."
