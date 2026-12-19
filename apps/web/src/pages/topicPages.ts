// Keep occupied slots while paused. New topics start a fresh page, so they
// cannot displace an existing bubble or steal its drag target.
export function topicPages<T extends { key: string }>(topics: T[], capacity: number, previous: string[][]) {
  const remaining = new Map(topics.map(topic => [topic.key, topic]));
  const pages: T[][] = [];
  for (const keys of previous) {
    const page: T[] = [];
    for (const key of keys) {
      const topic = remaining.get(key);
      if (topic) {
        page.push(topic);
        remaining.delete(key);
      }
    }
    if (page.length) pages.push(page);
  }
  const additions = [...remaining.values()];
  for (let i = 0; i < additions.length; i += capacity) {
    pages.push(additions.slice(i, i + capacity));
  }
  return pages;
}
