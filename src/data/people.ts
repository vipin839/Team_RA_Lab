// Full names behind the "Surname I" authors in the paper list, so a search for a
// person's full name works. Initials that fit two people are left out.
import team from './team.json';
const names = [
  team.pi.name, ...team.groups.flatMap((g) => g.people.map((p) => p.name)), ...team.projectStudents.map((p) => p.name),
  ...team.alumni.flatMap((g) => g.people.map((p) => p.name)), ...team.projectAlumni,
].map((n) => n.replace(/^Dr\.\s*/, '').trim());
const byAuthor = new Map<string, Set<string>>();
for (const n of names) {
  const w = n.split(/\s+/);
  if (w.length < 2) continue;
  const key = `${w.at(-1)} ${w[0][0]}`.toLowerCase();
  byAuthor.set(key, (byAuthor.get(key) ?? new Set()).add(n));
}
// Checked against the full author names in PubMed.
const JUHI = ['10.1021/acschembio.1c00732', '10.1016/j.jbc.2022.102208'];
const JAYANTI = ['10.1021/jacsau.3c00374', '10.1016/j.jbc.2022.102399', '10.1128/jb.00179-22', '10.1016/j.jsb.2021.107747'];
// Lab members whose surname and initial belong to someone else in the paper list.
const NOT_AUTHORS = new Set(['Ankit Singh', 'Suketu Dutta', 'Ankan Das']);
export const fullNames = (authors: string, doi: string) => authors.split(', ').flatMap((a) => {
  if (a === 'Singh J') return JUHI.includes(doi) ? ['Juhi Singh'] : JAYANTI.includes(doi) ? ['Jayanti Singh'] : [];
  const m = a.match(/^(.+) ([A-Z])[A-Z]*$/);
  const found = m && byAuthor.get(`${m[1]} ${m[2]}`.toLowerCase());
  return found?.size === 1 ? [...found].filter((n) => !NOT_AUTHORS.has(n)) : [];
});
