type TopicLike = {
  name: string;
  isActive?: boolean;
};

export function normalizeActivityTopicName(value: FormDataEntryValue | string | null | undefined) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizeActivityTopicCategory(value: FormDataEntryValue | string | null | undefined) {
  return normalizeActivityTopicName(value) || null;
}

export function buildActivityTopicOptions(topics: TopicLike[]) {
  return Array.from(
    new Set(
      topics
        .filter((topic) => topic.isActive !== false)
        .map((topic) => normalizeActivityTopicName(topic.name))
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
}

export function getActivityTopicSyncPaths(siteId: string) {
  return [
    `/${siteId}/topics`,
    `/${siteId}/activities/new`,
    `/${siteId}/schedule`,
  ];
}
