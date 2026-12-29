# RA Lab website

The website of the Structural Biochemistry Lab (Dr. Ruchi Anand), Department of
Chemistry, IIT Bombay. It is a static site built with [Astro](https://astro.build).
There is no server, login or admin panel.

Live design sample: <https://vipin839.github.io/Team_RA_Lab/>

Text, photos and figures come from the lab's current site,
<https://structuralbioiitb.wixsite.com/ruchianand>. The 3D molecules are drawn from
Protein Data Bank coordinates.

## Work on it

Needs Node.js 22.23.4 or newer.

```bash
npm install
npm run dev        # live preview while editing
npm test           # structure parser tests
npm run zip        # build, check every link, write ra-lab-github-pages.zip
```

## Change the content

Everything people read is in `src/data/`:

| File | Holds |
| --- | --- |
| `site.json` | Contact details, welcome text, funders, outside links |
| `research.json`, `themes.json` | Research sections, their text and figure descriptions |
| `team.json` | Principal investigator, members, project students, alumni |
| `publications.json`, `patents.json` | Papers and patents, newest first |
| `structures.json` | Molecules, their colours and colour key |
| `people.ts` | Lets the paper search find members by full name |

**Add a person:** save a square photo, 480 px or larger, as
`public/photos/first-last.webp`, then add an entry with `"photo": "first-last"` in
`team.json`. Without a photo the card shows initials.

**Change a research figure:** replace `public/figures/<topic>.webp`.

**Add a molecule:** add an entry to `structures.json`, then run
`npm run structures -- <PDB ID>` and `npm run stills -- <PDB ID>` (the second needs
Playwright; see the top of `scripts/render-stills.mjs`). Colour names are listed in
`BASES` in `src/scripts/molecule.ts`.

**When this becomes the official site,** set `"official": true` in `site.json` to
remove the "Design study" line in the footer.

## Publish on GitHub Pages

Nothing is published automatically. Choose one way:

- **From this repository:** in Settings, Pages, set Source to "GitHub Actions". Then
  open Actions, "Publish to GitHub Pages", and press "Run workflow".
  Do this after every change: a push alone does not update the live site.
- **From the ZIP:** unzip it into the branch or folder that Pages serves. Keep the
  hidden `.nojekyll` file.

The site works at any address, including `user.github.io/repository/`.
