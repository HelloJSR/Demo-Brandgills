"use client";

import { CollaborationBoard } from "@/components/collaboration/CollaborationBoard";
import { SearchProvider } from "@/components/shell/SearchContext";

// Local-only check (never pushed): the collaborations filter bar wraps instead of sliding.
export default function Page() {
  return (
    <div style={{ padding: 24, maxWidth: 1340 }}>
      <SearchProvider>
        <CollaborationBoard rows={[]} basePath="/brand/collaborations" country="IN" />
      </SearchProvider>
    </div>
  );
}
