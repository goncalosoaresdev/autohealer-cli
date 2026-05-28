export function normalizeVersionTag(tag: string): string {
  return tag.trim().replace(/^v/, "");
}

export function withVersionPrefix(tag: string): string {
  const plain = normalizeVersionTag(tag);
  return plain.length > 0 ? `v${plain}` : tag;
}

export function parseVersionParts(tag: string): [number, number, number] {
  const plain = normalizeVersionTag(tag);
  const [major = "0", minor = "0", patch = "0"] = plain.split(".");

  return [Number(major), Number(minor), Number(patch)];
}

export function compareVersionTags(left: string, right: string): -1 | 0 | 1 {
  const leftParts = parseVersionParts(left);
  const rightParts = parseVersionParts(right);

  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] > rightParts[index]) {
      return 1;
    }

    if (leftParts[index] < rightParts[index]) {
      return -1;
    }
  }

  return 0;
}
