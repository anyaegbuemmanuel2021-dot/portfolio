const SECTION_HEADINGS = [
  ['problem', 'The problem', /^(?:the\s+)?(?:problem(?:\s+it\s+solves)?|challenge)$/i],
  ['contribution', 'My contribution', /^(?:my\s+)?(?:contribution|role)$/i],
  ['results', 'Results', /^(?:results?|outcomes?|impact)$/i],
];

export function splitProjectDescription(source = '') {
  const sections = [];
  const overview = [];
  let current = null;
  for (const line of String(source || '').replace(/\r\n?/g, '\n').split('\n')) {
    const heading = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
    const known = heading && SECTION_HEADINGS.find(([, , pattern]) => pattern.test(heading[1].trim()));
    if (known) {
      current = { key: known[0], title: known[1], lines: [] };
      sections.push(current);
      continue;
    }
    (current ? current.lines : overview).push(line);
  }
  return {
    overview: overview.join('\n').trim(),
    sections: sections.map(({ key, title, lines }) => ({ key, title, body: lines.join('\n').trim() })).filter(section => section.body),
  };
}
