export function buildAssessmentScalesHref(
  siteId: string,
  options: {
    elderId?: string | null;
    focus?: string | null;
    edit?: boolean;
  } = {}
) {
  const params = new URLSearchParams();
  if (options.elderId) params.set('elder', options.elderId);
  if (options.focus) params.set('focus', options.focus);
  if (options.edit) params.set('edit', '1');

  const query = params.toString();
  const hash = options.elderId ? `#elder-${encodeURIComponent(options.elderId)}` : '';
  return `/${siteId}/elders/assessment-scales${query ? `?${query}` : ''}${hash}`;
}
