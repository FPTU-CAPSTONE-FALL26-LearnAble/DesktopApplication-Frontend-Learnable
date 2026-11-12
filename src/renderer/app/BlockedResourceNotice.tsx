import { useEffect, useState } from "react";
import type { BlockedKind, BlockedResource, ResourceApi } from "@shared/contracts/resources";

const text: Record<BlockedKind, string> = {
  navigation: "A page that is not approved for this exam was blocked.",
  redirect: "A redirect to a page that is not approved was blocked.",
  popup: "A new window was blocked. Links do not open outside the exam.",
  download: "A download was blocked.",
  frame: "An embedded page that is not approved was blocked.",
  request: "A connection that is not approved for this exam was blocked.",
  "clipboard-copy": "Copying is not permitted in this exam.",
  "clipboard-cut": "Cutting is not permitted in this exam.",
  "clipboard-paste": "Pasting is not permitted in this exam.",
  print: "Printing and saving the page are not permitted in this exam.",
  "developer-tools": "Developer tools are not available in this exam.",
  "view-source": "Viewing page source is not available in this exam.",
  reload: "Reloading is not available during the exam, because it would end the protected session.",
  "context-menu": "The context menu is not available in this exam.",
  "alt-tab": "Switching applications with Alt+Tab is blocked during this exam.",
  "alt-esc": "Switching applications with Alt+Esc is blocked during this exam.",
  "ctrl-esc": "The Start menu shortcut (Ctrl+Esc) is blocked during this exam.",
  "windows-key": "The Windows key is blocked during this exam.",
  "windows-tab": "Task View (Windows key + Tab) is blocked during this exam.",
  "alt-f4": "Closing the window with Alt+F4 is blocked during this exam.",
};

/** Outside the router so it stays visible across routes. Shows redacted origin and path only. */
export function BlockedResourceNotice({ api = window.learnable?.resources }: { api?: ResourceApi }) {
  const [blocked, setBlocked] = useState<BlockedResource>();
  useEffect(() => api?.onBlocked(setBlocked), [api]);
  if (!blocked) return null;
  return <section aria-label="Blocked resource" className="border-b border-amber-500 bg-amber-50 px-4 py-3 text-xl text-slate-950">
    <p role="status">{text[blocked.kind]} Your exam and answers are not affected.</p>
    {blocked.label && <p>Blocked address: <code>{blocked.label}</code></p>}
    <button type="button" className="mt-2 min-h-11 rounded border border-slate-950 px-4 py-2" onClick={() => setBlocked(undefined)}>Dismiss</button>
  </section>;
}
