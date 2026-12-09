const HOME = "page=Start";

export function createAppNavigation(browser) {
  const read = () => {
    const route = new URLSearchParams(browser.location.hash.slice(1));
    if (!route.get("page")) route.set("page", "Start");
    return route;
  };
  function write(method, level, route) {
    browser.history[method]({ ...browser.history.state, herbalNavigation: level }, "", `${browser.location.pathname}${browser.location.search}#${route}`);
  }
  const initial = read();
  const initialLevel = browser.history.state?.herbalNavigation;
  const basePage = new URLSearchParams(initial);
  basePage.delete("pharmacy");
  if (!["home", "page", "pharmacy"].includes(initialLevel)) {
    write("replaceState", "home", new URLSearchParams(HOME));
    if (basePage.toString() !== HOME) write("pushState", "page", basePage);
  } else if (initial.get("pharmacy") && initialLevel !== "pharmacy") {
    write("replaceState", initialLevel, basePage);
  }
  if (initial.get("pharmacy") && initialLevel !== "pharmacy") write("pushState", "pharmacy", initial);

  let nextPage = null;
  function go(route) {
    const level = browser.history.state?.herbalNavigation || "home";
    if (route.get("pharmacy")) {
      write(level === "pharmacy" || level === "dialog" ? "replaceState" : "pushState", "pharmacy", route);
    } else if (level === "pharmacy" || level === "dialog") {
      // Remove the overlay/detail entry before changing pages, so it never becomes an extra Back step.
      const closing = nextPage !== null;
      nextPage = route;
      if (!closing) browser.history.back();
      return false;
    } else {
      const method = level === "home" && route.toString() !== HOME ? "pushState" : "replaceState";
      write(method, method === "pushState" ? "page" : level, route);
    }
    return true;
  }
  return {
    read,
    go,
    openDialog() {
      const level = browser.history.state?.herbalNavigation;
      if (level === "home" || level === "page") write("pushState", "dialog", read());
    },
    onPopState() {
      if (nextPage) {
        const route = nextPage;
        nextPage = null;
        go(route);
      }
      return read();
    },
  };
}

export const LEGACY_TAB_ALIASES = {
  Reports: { tab: "Dashboard", subtab: "reports" },
  Returns: { tab: "Inventory", subtab: "returns" },
  Movements: { tab: "Inventory", subtab: "movements" },
  Pharmacies: { tab: "Collections", subtab: "pharmacies" },
  Expenses: { tab: "Finance", subtab: "expenses" },
  SupplierPayments: { tab: "Finance", subtab: "supplier_payments" },
  Controls: { tab: "Finance", subtab: "review" },
  Audit: { tab: "Team", subtab: "audit" },
};

export function resolveTabRoute(page) {
  const name = String(page || "").trim() || "Start";
  if (Object.hasOwn(LEGACY_TAB_ALIASES, name)) return { ...LEGACY_TAB_ALIASES[name] };
  return { tab: name, subtab: "" };
}

export function returnToStart() {
  window.dispatchEvent(new Event("herbal-go-home"));
}
