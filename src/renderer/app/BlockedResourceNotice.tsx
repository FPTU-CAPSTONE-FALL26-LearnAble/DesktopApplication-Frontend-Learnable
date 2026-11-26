import { useEffect, useState } from "react";
import type { BlockedResource, ResourceApi } from "@shared/contracts/resources";
import { blockedResource as t } from "@/strings";

/** Outside the router so it stays visible across routes. Shows redacted origin and path only. */
export function BlockedResourceNotice({ api = window.learnable?.resources }: { api?: ResourceApi }) {
  const [blocked, setBlocked] = useState<BlockedResource>();
  useEffect(() => api?.onBlocked(setBlocked), [api]);
  if (!blocked) return null;
  return <section aria-label={t.label} className="border-b border-amber-500 bg-amber-50 px-4 py-3 text-xl text-slate-950">
    <p role="status">{t.notice(t.kinds[blocked.kind])}</p>
    {blocked.label && <p>{t.address} <code>{blocked.label}</code></p>}
    <button type="button" className="mt-2 min-h-11 rounded border border-slate-950 px-4 py-2" onClick={() => setBlocked(undefined)}>{t.dismiss}</button>
  </section>;
}
