import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function component(name, globals) {
  const start = source.indexOf(`function ${name}(`);
  const code = source.slice(start, source.indexOf("\nfunction ", start + 1));
  const states = [], refs = [], effects = [];
  let stateIndex = 0, refIndex = 0, first = true;
  const render = runInNewContext(transformSync(`${code}\n${name};`, { loader: "jsx" }).code, {
    React: { Fragment: "fragment", createElement: (tag, props, ...children) => ({ tag, props: props || {}, children }) },
    useState(initial) { const i = stateIndex++; if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial; return [states[i], (value) => { states[i] = typeof value === "function" ? value(states[i]) : value; }]; },
    useRef(initial) { return refs[refIndex++] ||= { current: initial }; },
    useEffect(setup) { if (first) effects.push(setup); },
    friendlySupabaseError: (error) => `Lokal: ${error.message || error.code}`,
    ...globals,
  });
  return { effects, render(props = {}) { stateIndex = refIndex = 0; const result = render(props); first = false; return result; } };
}
function nodes(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => nodes(child, predicate));
  if (!node || typeof node !== "object") return [];
  return [...(predicate(node) ? [node] : []), ...nodes(node.children, predicate)];
}

let authListener, unsubscribed = 0, getSessionCalls = 0;
const initialLookup = deferred();
const app = component("App", {
  supabase: { auth: {
    getSession() { getSessionCalls++; return initialLookup.promise; },
    onAuthStateChange(callback) { authListener = callback; return { data: { subscription: { unsubscribe() { unsubscribed++; authListener = null; } } } }; },
  } },
  hasSupabaseConfig: true, initialTheme: () => "light", THEME_KEY: "theme",
  document: { documentElement: { dataset: {} } }, localStorage: { setItem() {} },
  ShellMessage: "shell", AuthScreen: "auth", Tracker: "tracker", SetupMissing: "setup",
});
assert.equal(app.render().tag, "shell");
const cleanups = app.effects.map((setup) => setup());
authListener("INITIAL_SESSION", null);
assert.equal(app.render().tag, "auth", "Initial auth event must release startup even if a separate lookup never settles");
authListener("SIGNED_IN", { user: { id: "a" } });
assert.equal(app.render().props.key, "a");
authListener("TOKEN_REFRESHED", { user: { id: "a", email: "a@example.test" } });
assert.equal(app.render().props.key, "a", "Token refresh must preserve the current account's tracker and drafts");
authListener("SIGNED_OUT", null);
initialLookup.resolve({ data: { session: { user: { id: "old" } } } });
await Promise.resolve();
assert.equal(app.render().tag, "auth", "An old initial lookup cannot restore a signed-out account");
authListener("SIGNED_IN", { user: { id: "b" } });
assert.equal(app.render().props.key, "b", "A different account must receive a new tracker state");
assert.equal(getSessionCalls, 0, "Use the SDK's initial session event instead of competing session sources");
cleanups.forEach((cleanup) => cleanup?.());
assert.equal(unsubscribed, 1);

const requests = [];
const auth = Object.fromEntries(["signInWithPassword", "signUp", "resend"].map((name) => [name, (args) => { const request = { name, args, ...deferred() }; requests.push(request); return request.promise; }]));
const login = component("AuthScreen", { supabase: { auth }, ShellMessage: "shell", APP_VERSION: "test", window: { location: { origin: "https://herbal.example" } } });
login.render();
const field = (type) => nodes(login.render(), (node) => node.tag === "input" && node.props.type === type)[0];
field("email").props.onChange({ target: { value: " father@example.test " } });
field("password").props.onChange({ target: { value: "  secret password  " } });
const form = () => nodes(login.render(), (node) => node.tag === "form")[0];
const event = (mode = "signin") => ({ preventDefault() {}, nativeEvent: { submitter: { value: mode } } });
assert.ok(form(), "Sign-in must use a native form so Enter and browser validation work");
assert.equal(field("email").props.required, true);
assert.equal(field("password").props.required, true);
const signingIn = form().props.onSubmit(event());
await form().props.onSubmit(event());
assert.equal(requests.length, 1, "Repeated login submission cannot send duplicate requests");
assert.equal(requests[0].name, "signInWithPassword");
assert.equal(requests[0].args.email, "father@example.test");
assert.equal(requests[0].args.password, "  secret password  ", "Never trim or rewrite passwords");
assert.equal(form().props["aria-busy"], true);
assert.ok(nodes(login.render(), (node) => node.tag === "button").every((node) => node.props.disabled));
requests[0].resolve({ error: { code: "invalid_credentials" } });
await signingIn;
assert.equal(form().props["aria-busy"], false);
assert.equal(field("password").props.value, "  secret password  ");
assert.ok(nodes(login.render(), (node) => node.props.role === "status").some((node) => node.children.includes("Lokal: invalid_credentials")));
const retry = form().props.onSubmit(event());
requests[1].reject(new TypeError("Failed to fetch"));
await retry;
assert.equal(form().props["aria-busy"], false, "Thrown network errors release the pending state and allow retry");
assert.ok(nodes(login.render(), (node) => node.props.role === "status").some((node) => node.children.includes("Lokal: Failed to fetch")));
const signup = form().props.onSubmit(event("signup"));
assert.equal(requests[2].name, "signUp");
assert.equal(requests[2].args.options.emailRedirectTo, "https://herbal.example");
requests[2].resolve({ error: null }); await signup;
const resendButton = () => nodes(login.render(), (node) => node.tag === "button" && node.props.type === "button")[0];
const resend = resendButton().props.onClick();
assert.equal(requests[3].name, "resend");
assert.equal(requests[3].args.type, "signup");
requests[3].resolve({ error: null }); await resend;
field("email").props.onChange({ target: { value: "   " } });
await resendButton().props.onClick();
assert.equal(requests.length, 4, "Empty email must not send a confirmation request");

const logoutRequests = [], clearedUsers = [];
const sidebar = component("AppSidebar", {
  supabase: { auth: { signOut(args) { const request = { args, ...deferred() }; logoutRequests.push(request); return request.promise; } } },
  clearOfflineSnapshot: async (userId) => { clearedUsers.push(userId); },
  primaryTabs: [], navGroups: [], tabIcons: {}, displayName: (value) => value, primaryTabLabel: (value) => value,
  Leaf: "leaf", LogOut: "logout", Menu: "menu", Dialog: "dialog",
});
const sidebarProps = { user: { id: "user-a", email: "a@example.test" }, tabs: [], activeTab: "Start", setActiveTab() {} };
const logoutButton = () => nodes(sidebar.render(sidebarProps), (node) => node.tag === "button" && node.props.className === "ghost sign-out")[0];
const leaving = logoutButton().props.onClick();
await logoutButton().props.onClick();
assert.equal(logoutRequests.length, 1);
assert.equal(logoutRequests[0].args.scope, "local", "Keluar must not sign the family out of their other devices");
assert.equal(logoutButton().props.disabled, true);
logoutRequests[0].resolve({ error: { message: "Offline" } }); await leaving;
assert.equal(logoutButton().props.disabled, false);
assert.deepEqual(clearedUsers, [], "Failed logout retains the offline snapshot for the still-signed-in account");
assert.ok(nodes(sidebar.render(sidebarProps), (node) => node.props.role === "alert").some((node) => node.children.includes("Lokal: Offline")));
const leavingAgain = logoutButton().props.onClick();
logoutRequests[1].reject(new TypeError("Failed to fetch")); await leavingAgain;
assert.equal(logoutButton().props.disabled, false, "Thrown logout failures also allow retry");
assert.deepEqual(clearedUsers, []);
const finalLogout = logoutButton().props.onClick();
logoutRequests[2].resolve({ error: null }); await finalLogout;
assert.deepEqual(clearedUsers, ["user-a"], "Successful logout clears only the current account's offline snapshot");
console.log("Initial auth events, account isolation, login retries and local logout passed");
