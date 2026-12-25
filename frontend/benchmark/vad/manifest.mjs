// IDs are the shared key for replay, report selection, and the private media map.
export function validateSampleIds(manifest) {
  if (!Array.isArray(manifest)) throw new Error('清单必须是数组');
  const ids = new Set();
  for (const [index, sample] of manifest.entries()) {
    const id = sample?.id;
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error(`清单第 ${index + 1} 项：ID 必须是非空字符串`);
    }
    if (ids.has(id)) throw new Error(`清单第 ${index + 1} 项：重复 ID ${JSON.stringify(id)}`);
    ids.add(id);
  }
}
