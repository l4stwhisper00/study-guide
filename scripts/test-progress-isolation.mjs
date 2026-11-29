import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = readFileSync(new URL("../supabase-client.js", import.meta.url), "utf8");

function createGuestHarness(initialValues) {
  const values = new Map(Object.entries(initialValues));
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  const client = {
    auth: {
      onAuthStateChange() {},
      async getSession() { return { data: { session: null }, error: null }; }
    },
    from() {
      throw new Error("A guest session must not query account data.");
    }
  };
  const window = {
    STUDY_GUIDE_SUPABASE: { url: "https://example.supabase.co", publishableKey: "sb_publishable_test" },
    supabase: { createClient: () => client },
    dispatchEvent() {}
  };
  const document = {
    readyState: "loading",
    addEventListener() {}
  };
  const context = {
    window,
    document,
    localStorage,
    location: { pathname: "/exams.html" },
    CustomEvent: class CustomEvent {
      constructor(type, options) { this.type = type; this.detail = options?.detail; }
    },
    console: { error() {}, warn() {}, debug() {} },
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000000" },
    setTimeout,
    Date,
    Promise,
    JSON,
    String,
    Number,
    Math
  };
  vm.runInNewContext(source, context, { timeout: 1000 });
  return { values, ready: window.studyGuideAuthReady };
}

const guestScores = JSON.stringify({ math: 82 });
const guestProgress = JSON.stringify({ "math:Числа": true });
const guestWorkspace = JSON.stringify({ compare: ["school-1"] });

const guest = createGuestHarness({
  nav_scores: guestScores,
  nav_done: guestProgress,
  nav_admissions_compare: guestWorkspace
});
await guest.ready;
assert.equal(guest.values.get("nav_scores"), guestScores, "guest exam scores must survive anonymous session restoration");
assert.equal(guest.values.get("nav_done"), guestProgress, "guest completed-topic marks must survive anonymous session restoration");
assert.equal(guest.values.get("nav_admissions_compare"), guestWorkspace, "guest admissions workspace must survive anonymous session restoration");
assert.equal(guest.values.has("nav_progress_owner"), false, "guest state must not acquire an account owner");

const previousAccount = createGuestHarness({
  nav_scores: guestScores,
  nav_done: guestProgress,
  nav_progress_owner: "previous-account",
  nav_admissions_compare: guestWorkspace,
  nav_admissions_owner: "previous-account"
});
await previousAccount.ready;
assert.equal(previousAccount.values.has("nav_scores"), false, "previous account scores must be cleared after sign-out");
assert.equal(previousAccount.values.has("nav_done"), false, "previous account progress must be cleared after sign-out");
assert.equal(previousAccount.values.has("nav_progress_owner"), false, "previous account owner marker must be cleared");
assert.equal(previousAccount.values.has("nav_admissions_compare"), false, "previous account admissions data must be cleared after sign-out");
assert.equal(previousAccount.values.has("nav_admissions_owner"), false, "previous admissions owner marker must be cleared");

console.log("Guest progress and account-isolation tests passed.");
