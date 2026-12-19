/** Links into the preview drill-down screens, shared with the existing report tables. */
export function pageDetailHref(path: string): string {
  return `/dashboard/pages/detail?path=${encodeURIComponent(path)}`;
}

export function channelHref(source: string, medium: string): string {
  return `/dashboard/channel?channel=${encodeURIComponent(`${source}|${medium}`)}`;
}
