// "Mr. John Smith" -> "JS"
export function initials(name?: string | null): string {
  const letters = (name ?? '')
    .replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  return letters || '?';
}
