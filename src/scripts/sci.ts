// Scientific typesetting for plain-text data: italic species names, and units
// that never split from their number.
const SPECIES = [
  'Xanthomonas citri', 'Toxoplasma gondii', 'Staphylococcus aureus', 'Mycobacterium smegmatis', 'Mycolicibacterium smegmatis',
  'Acinetobacter calcoaceticus', 'Streptomyces coelicolor', 'Streptomyces fradiae', 'Nitrosomonas europaea', 'Salmonella typhimurium',
  'Thermotoga maritima', 'Thermus thermophilus', 'T. thermophilus', 'Bacillus subtilis', 'Escherichia coli', 'Homo sapiens', 'E. coli', 'S. coelicolor', 'Streptomyces',
];
const re = new RegExp(`(${SPECIES.map((s) => s.replace('.', '\\.')).join('|')})`, 'g');
export const sci = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(re, '<i>$1</i>')
  .replace(/\b(?:\d-aza(?:uracil|cytosine)|P-HoPan|X-ray)/g, '<span class="nowrap">$&</span>')
  .replace(/(\d) (Å|kDa|ppb|ppm|μg\/mL)/g, '$1\u00a0$2');
