"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

interface SearchContextValue {
  query: string;
  setQuery: (q: string) => void;
}

const SearchContext = createContext<SearchContextValue | null>(null);

// One topbar search box, shared across every page via context instead of
// each page owning its own local search input — the query resets whenever
// the route changes so a leftover "nike" search from Campaigns doesn't
// silently carry over and filter Discovery down to nothing. Resetting is
// done during render (comparing against the last-seen pathname) rather than
// in a useEffect, so the reset lands in the same commit as the navigation
// instead of triggering a visible extra render pass.
export function SearchProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const pathname = usePathname();
  const [lastPathname, setLastPathname] = useState(pathname);

  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setQuery("");
  }

  return <SearchContext.Provider value={{ query, setQuery }}>{children}</SearchContext.Provider>;
}

export function useGlobalSearch() {
  const ctx = useContext(SearchContext);
  if (!ctx) throw new Error("useGlobalSearch must be used within a SearchProvider");
  return ctx;
}
