/**
 * Sonoma's public-comment passage (opuspopuli#1495), held against the first
 * page of the Board of Supervisors' December 8, 2026 agenda (a public
 * record). The fixture is the text the platform's PDF extractor made of it,
 * page break included. This checks the config still describes it: the
 * passage's labels are there, in order, and once; the lines it drops are
 * exactly the page's furniture; and what's left says how to comment in
 * person, remotely and in writing.
 *
 * To record a new agenda's text, with the monorepo's extraction-provider
 * built:
 *   node -e "require('<monorepo>/packages/extraction-provider/dist')
 *     .PdfExtractor.extract(require('fs').readFileSync('<agenda>.pdf'))
 *     .then(t => require('fs').writeFileSync('<fixture>.txt', t))"
 * then keep the text through the section after the passage.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface PublicComment {
  from: string;
  to: string;
  dropLines: string[];
}

const read = (...path: string[]) =>
  readFileSync(join(__dirname, ...path), 'utf8');
const sonoma = JSON.parse(
  read('..', 'regions', 'california', 'counties', 'sonoma', 'sonoma.json'),
) as {
  config: {
    dataSources: { dataType: string; publicComment?: PublicComment }[];
  };
};
const config = sonoma.config.dataSources.find(
  (s) => s.dataType === 'meetings' && s.publicComment,
)?.publicComment as PublicComment;
const agenda = read('fixtures', 'agendas', 'sonoma-2026-12-08-agenda.txt');

/** The passage's lines as the platform sees them: whitespace collapsed. */
const passageLines = (() => {
  const start = agenda.indexOf(config.from);
  const end = agenda.indexOf(config.to, start);
  return agenda
    .slice(start, end)
    .split(/[\n\f]/)
    .map((line) => line.replaceAll(/\s+/g, ' ').trim())
    .filter((line) => line !== '' && !/^-- \d+ of \d+ --$/.test(line));
})();
const drops = config.dropLines.map((p) => new RegExp(`^(?:${p})$`));
const dropped = (line: string) => drops.some((p) => p.test(line));

describe('Sonoma public comment, from its agenda (opuspopuli#1495)', () => {
  it('finds the passage: its start once, and its end after it', () => {
    expect(agenda.split(config.from)).toHaveLength(2);
    expect(agenda.indexOf(config.to)).toBeGreaterThan(
      agenda.indexOf(config.from),
    );
  });

  it("drops exactly the page's footer and running header", () => {
    expect(passageLines.filter(dropped)).toEqual([
      'Page 1 of 23',
      'Board of Supervisors Agenda December 8, 2026',
    ]);
  });

  it('keeps how to comment in person, remotely and in writing', () => {
    const kept = passageLines.filter((line) => !dropped(line)).join(' ');
    expect(kept).toMatch(
      /^PUBLIC COMMENT: Public Comment may be made live in person/,
    );
    expect(kept).toContain(
      'submitted in writing in advance of the meeting to bos@sonomacounty.gov.',
    );
    expect(kept).toContain('Webinar and Registration Link: https://');
    expect(kept).toContain(
      'LISTEN AND PARTICIPATE IN THE MEETING IN ZOOM BY PHONE:',
    );
    expect(kept).toContain('4. LISTEN AND ATTEND IN PERSON:');
  });
});
