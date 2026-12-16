import { useEffect, useState } from "react";

export type RouteId = "upload" | "overview" | "products" | "issues" | "reviews" | "try" | "model";
export const ROUTES: RouteId[] = ["upload", "overview", "products", "issues", "reviews", "try", "model"];

function parse(hash: string): RouteId {
  const id = hash.replace(/^#\/?/, "") as RouteId;
  return ROUTES.includes(id) ? id : "upload";
}

/** Tiny hash router: #/overview, #/products ... so a refresh keeps you on the same page. */
export function useRoute(): RouteId {
  const [route, setRoute] = useState<RouteId>(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function go(route: RouteId): void {
  window.location.hash = `#/${route}`;
}
