import { useEffect, useState } from "react";
import type { BlockedResource, ResourceApi } from "@shared/contracts/resources";
import { blockedResource as t } from "@/strings";
import { statusToneClass } from "@/lib/accessibility/statusTone";
import { Button } from "@/shared/ui/primitives/button";
import { cn } from "@/shared/ui/cn";

/** Outside the router so it stays visible across routes. Shows redacted origin and path only. */
export function BlockedResourceNotice({ api = window.learnable?.resources }: { api?: ResourceApi }) {
  const [blocked, setBlocked] = useState<BlockedResource>();
  useEffect(() => api?.onBlocked(setBlocked), [api]);
  if (!blocked) return null;
  return <section aria-label={t.label} className={cn("border-b border-border px-4 py-3 text-xl", statusToneClass.warning)}>
    <p role="status">{t.notice(t.kinds[blocked.kind])}</p>
    {blocked.label && <p>{t.address} <code>{blocked.label}</code></p>}
    <Button type="button" variant="outline" size="exam" className="mt-2" onClick={() => setBlocked(undefined)}>{t.dismiss}</Button>
  </section>;
}
