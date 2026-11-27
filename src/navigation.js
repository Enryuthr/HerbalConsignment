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
  if (!["home", "page"].includes(browser.history.state?.herbalNavigation)) {
    write("replaceState", "home", new URLSearchParams(HOME));
    if (initial.toString() !== HOME) write("pushState", "page", initial);
  }
  return {
    read,
    openDialog() {
      if (browser.history.state?.herbalNavigation === "home") write("pushState", "page", read());
    },
    go(route) {
      const level = browser.history.state?.herbalNavigation || "home";
      // Keep one secondary-page entry so Back always leads to Mulai.
      const method = level === "home" && route.toString() !== HOME ? "pushState" : "replaceState";
      write(method, method === "pushState" ? "page" : level, route);
    },
  };
}

export function returnToStart() {
  window.dispatchEvent(new Event("herbal-go-home"));
}
