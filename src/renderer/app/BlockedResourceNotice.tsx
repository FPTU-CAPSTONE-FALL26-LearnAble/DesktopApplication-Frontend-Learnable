import { useEffect, useState } from "react";
import type { BlockedKind, BlockedResource, ResourceApi } from "@shared/contracts/resources";

const text: Record<BlockedKind, string> = {
  navigation: "A page that is not approved for this exam was blocked.",
  redirect: "A redirect to a page that is not approved was blocked.",
  popup: "A new window was blocked. Links do not open outside the exam.",
  download: "A download was blocked.",
  frame: "An embedded page that is not approved was blocked.",
  request: "A connection that is not approved for this exam was blocked.",
};

/** Outside the router so it stays visible across routes. Shows redacted origin and path only. */
export function BlockedResourceNotice({ api = window.learnable?.resources }: { api?: ResourceApi }) {
  const [blocked, setBlocked] = useState<BlockedResource>();
  useEffect(() => api?.onBlocked(setBlocked), [api]);
  if (!blocked) return null;
  return <section aria-label="Blocked resource" className="border-b border-amber-500 bg-amber-50 px-4 py-3 text-xl text-slate-950">
    <p role="status">{text[blocked.kind]} Your exam and answers are not affected.</p>
    <p>Blocked address: <code>{blocked.label}</code></p>
    <button type="button" className="mt-2 min-h-11 rounded border border-slate-950 px-4 py-2" onClick={() => setBlocked(undefined)}>Dismiss</button>
  </section>;
}
