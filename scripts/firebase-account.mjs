// Makes sure the Firebase CLI uses an account that can see this project, before a deploy.
//
// 1. The account in use can see the project: nothing changes.
// 2. Another signed-in account can: this folder switches to it.
// 3. None can: Google sign-in opens in the browser, and the new account is added.
//
// The choice is saved for this folder only (firebase login:use) and nobody is signed out,
// so other projects on this computer keep their own accounts.
// The project comes from .firebaserc. Run from the project root: node scripts/firebase-account.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FIREBASE = "npx --yes firebase-tools@16.0.1";
const project = JSON.parse(readFileSync(".firebaserc", "utf8")).projects.default;

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

// A single command string with shell: true, because npx is a .cmd file on Windows.
function firebase(args, { interactive = false } = {}) {
  const result = spawnSync(`${FIREBASE} ${args}`, {
    shell: true,
    encoding: "utf8",
    stdio: interactive ? "inherit" : ["ignore", "pipe", "pipe"],
    env: interactive ? process.env : { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  return { ok: result.status === 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// Reads the plain text list: the --json version also prints the saved tokens.
function signedInAccounts() {
  const { ok, stdout, stderr } = firebase("login:list");
  if (!ok) fail(`Could not run the Firebase CLI:\n${stderr || stdout}`);
  const current = stdout.match(/^Logged in as (\S+@\S+)/m)?.[1];
  const others = [...stdout.matchAll(/^ - (\S+@\S+)/gm)].map((match) => match[1]);
  return { current, all: current ? [current, ...others] : [] };
}

function canSeeProject(email) {
  if (!/^[\w.+-]+@[\w.-]+$/.test(email)) return false; // it goes into a shell command
  const { stdout } = firebase(`projects:list --json --account ${email}`);
  let reply;
  try {
    reply = JSON.parse(stdout);
  } catch {
    reply = {};
  }
  if (reply.status !== "success") {
    console.log(`  ${email}: could not check (expired sign-in, or no connection)`);
    return false;
  }
  const found = reply.result.some((p) => p.projectId === project);
  console.log(`  ${email}: ${found ? "has" : "no"} access to ${project}`);
  return found;
}

// Returns true once this folder uses an account that can see the project.
function useMatchingAccount({ current, all }) {
  const match = all.find(canSeeProject);
  if (!match) return false;
  if (match !== current && !firebase(`login:use ${match}`).ok) {
    fail(`Could not switch this folder to ${match}.`);
  }
  console.log(`Firebase account for this folder: ${match}`);
  return true;
}

console.log(`Checking the Firebase account for ${project}...`);
const accounts = signedInAccounts();
if (!useMatchingAccount(accounts)) {
  if (!process.stdin.isTTY) {
    fail(`No signed-in Firebase account can see ${project}. Run this in a terminal to sign in.`);
  }
  console.log(`\nSign in with the Google account that owns ${project}.\n`);
  // login:add keeps the other accounts, but needs one to exist already.
  if (!firebase(accounts.all.length ? "login:add" : "login", { interactive: true }).ok) {
    fail("Firebase sign-in did not finish. Nothing was deployed.");
  }
  if (!useMatchingAccount(signedInAccounts())) {
    fail(`That account can't see ${project} either. Nothing was deployed.`);
  }
}
