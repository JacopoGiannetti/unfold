"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};
/* parametro della query string (null sul server) */
export const useQueryParam = (name: string) =>
  useSyncExternalStore(noop, () => new URLSearchParams(location.search).get(name), () => null);
/* origine della pagina, es. https://unfold.app ("" sul server) */
export const useOrigin = () => useSyncExternalStore(noop, () => location.origin, () => "");
