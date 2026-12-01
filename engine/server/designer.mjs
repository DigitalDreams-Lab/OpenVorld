// Drafting a vorld from what was read on a website: its profile (name, what it does, slogan, mission, brief, brand voice and
// colors) and a crew that fits the work. The founder reviews the draft in the new-vorld form before anything is created.
// It uses the quick-thinking model the founder picked (think.mjs: Gemini or any OpenAI-compatible model), and shows it the
// site's logo and share image when there are any.
import { fetchImage, saturation, logoPalette } from './site.mjs';
import { askJson, ThinkError } from './think.mjs';
import { cleanGender, cleanLanguage } from './voices.mjs';

const S = (description) => ({ type: 'STRING', description });
const schemaFor = (mode) => ({
  type: 'OBJECT',
  properties: {
    name: S('The name of the business or project as it writes it.'),
    about: S('What it does and for whom, in one or two plain sentences (max 300 characters).'),
    slogan: S('Its slogan or tagline, at most 60 characters. Use the one on the site if there is one (shortened to fit, keeping its meaning and language); otherwise write a short one in its voice.'),
    mission: S('Why it exists, in one sentence.'),
    language: { type: 'STRING', enum: ['en', 'fr', 'de', 'es', 'pt'], description: 'The language of its own customers and website: en, fr, de, es or pt; en when it is another one.' },
    voice: S('The brand voice in a few words, e.g. "warm, calm and a little playful".'),
    brief: S('The brief every crew member reads before every task: plain markdown, 1500 to 4000 characters, with these sections in order: "## What we offer" (each product or service, concretely, with prices or plans when the pages state them), "## Who it is for", "## What makes us different", "## Market and competitors" (from the market search, when there is one), "## Key facts" (bullets: numbers, places, integrations, anything the pages state), "## Priorities now" (3 things a new crew should push first, inferred from the site), "## How we talk" (voice, words to use and to avoid). Only what the pages and the search support: write "not stated on the site" instead of guessing.'),
    colors: { type: 'ARRAY', items: S('A brand color as #rrggbb.'), description: '2 to 4 brand colors, the main one first.' },
    crew: {
      type: 'ARRAY', description: mode === 'office'
        ? 'The management team the founder starts with: 4 to 6 people, each holding a REAL position this business needs (see the rules). The founder is the person reading this, so never include a CEO or founder.'
        : 'The crew the founder starts with: 3 to 6 people, each owning one area of the work this business or project needs most. The founder is the person reading this, so never include a founder.',
      items: {
        type: 'OBJECT',
        properties: {
          name: S('A human first name that clearly belongs to a man or a woman (and to the language of the site), different for every member.'),
          gender: { type: 'STRING', enum: ['male', 'female'], description: 'The gender of the person that first name belongs to. Mix men and women.' },
          intro: S('What this member says out loud to the founder on the first day, in first person, in the site\'s language: their name, position and what they will own, warm and in their personality (max 220 characters, two short sentences).'),
          job: S(mode === 'office' ? 'The position, using the standard abbreviation when there is one: CTO, CMO, COO, CFO, CPO, CCO, CRO, CDO, CISO, or a "Head of …" title. At most 4 words, never "Assistant".' : 'Their role in a few words (e.g. Writer, Developer, Researcher, Designer, Community lead). At most 4 words.'),
          function: S('What this member owns in THIS business or project, concretely (max 200 characters).'),
          personality: S('A short personality that fits the brand (max 120 characters).'),
          objectives: { type: 'ARRAY', items: S('One objective, max 160 characters.'), description: '2 to 4 concrete objectives for this member here: what they must achieve, and how a good result is measured.' },
        },
        required: ['name', 'gender', 'intro', 'job', 'function', 'personality', 'objectives'],
      },
    },
  },
  required: ['name', 'about', 'slogan', 'mission', 'language', 'voice', 'brief', 'colors', 'crew'],
});

const systemFor = (mode) => `You set up a vorld in OpenVorld, where a founder works with a crew of AI agents on their business or project.
From what was read on its website, describe it truthfully and pick the crew it needs first.
Rules: use only what the site supports; never invent customers, numbers or awards. Keep the site's own language for names, the slogan
and the intros, and write everything else in English. ${mode === 'office'
    ? 'The crew is a MANAGEMENT TEAM with real titles: always a CTO and a CMO, plus 2 to 4 others this business needs most, chosen from COO (operations, delivery), CFO (money, pricing, funding), CPO (product), CCO (customers, support), CRO (sales, partnerships), CDO (design, brand), CISO (security), or a "Head of …" title when no C-title fits. Pick by what THIS business does.'
    : 'The crew is a small team of makers, each owning one area of the work this business or project needs most (building, writing, research, design, community, sales…). Pick by what THIS one does.'} Each owns one area; no overlaps.
Brand colors: look at the logo and the share image and name the colors you really see there (the main brand color first). The measured logo colors and the brand-named CSS variables are strong evidence; the list of most-used CSS colors is noisy, so use it only when the logo gives nothing. No greys, no white, no black.
Write the "brief" as a complete, factual briefing that someone joining tomorrow could act on, each member's "function" as their concrete mission here and their "objectives" as measurable goals that follow from the brief, never a generic job description.`;

function promptFor(site, logoColors = [], shareColors = []) {
  const colors = site.colors?.brand?.map((c) => `${c.hex} (used ${c.count}x)`).join(', ') || 'none found';
  return [
    `Website: ${site.url}`,
    site.title && `Title: ${site.title}`,
    site.site_name && `Site name: ${site.site_name}`,
    site.description && `Description: ${site.description}`,
    site.headings?.length && `Headings: ${site.headings.join(' | ')}`,
    site.theme_color && `Theme color: ${site.theme_color}`,
    logoColors.length && `Dominant colors measured from the logo's pixels: ${logoColors.map((c) => `${c.hex} (${Math.round(c.share * 100)}% of the logo)`).join(', ')}`,
    shareColors.length && `Dominant colors measured from the share image's pixels (may be a photo, weigh them against the logo): ${shareColors.map((c) => `${c.hex} (${Math.round(c.share * 100)}%)`).join(', ')}`,
    site.brand_vars?.length && `Brand-named CSS variables: ${site.brand_vars.map((v) => `--${v.name}: ${v.hex}`).join(', ')}`,
    `Colors in its CSS, most used first (noisy): ${colors}`,
    `Page text:\n${site.text || '(no text)'}`,
    ...(site.pages ?? []).map((pg) => `Another page of the site (${pg.url}):\n${pg.text}`),
    site.market && `The market around it (a web search, may be imperfect):\n${site.market.summary}${site.market.sources.length ? '\nSources: ' + site.market.sources.map((x) => x.title).join(' | ') : ''}`,
  ].filter(Boolean).join('\n');
}

const clip = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const clipText = (v, n) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
const HEX = /^#[0-9a-f]{6}$/;

/** Make whatever the model said safe to hand to the form: lengths, counts, unique names, valid colors. */
export function cleanDesign(out, site) {
  const crew = [], names = new Set();
  for (const t of Array.isArray(out?.crew) ? out.crew : Array.isArray(out?.team) ? out.team : []) {
    const name = clip(t?.name, 40).split(' ')[0];
    if (!name || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    crew.push({ name, gender: cleanGender(t.gender), intro: clip(t.intro, 300), job: clip(t.job, 40) || 'Generalist', function: clip(t.function, 400), personality: clip(t.personality, 200), objectives: (Array.isArray(t.objectives) ? t.objectives : []).map((o) => clip(o, 200)).filter(Boolean).slice(0, 5) });
    if (crew.length === 6) break;
  }
  if (!crew.length) throw new ThinkError('the model did not suggest a crew');
  let colors = (Array.isArray(out?.colors) ? out.colors : []).map((c) => String(c).trim().toLowerCase()).filter((c) => HEX.test(c) && saturation(c) > 0.12);
  if (!colors.length) colors = [...(site.logo_colors ?? []).map((c) => c.hex), site.theme_color, ...(site.share_colors ?? []).slice(0, 2).map((c) => c.hex), ...(site.brand_vars ?? []).map((v) => v.hex), ...(site.colors?.brand ?? []).map((c) => c.hex)].filter((c) => c && saturation(c) > 0.18);
  // the main color has to be one the logo really has: when the model's first pick is far from every measured logo color, the logo's own leads
  const near = (a, b) => [1, 3, 5].reduce((sum, k) => sum + Math.abs(parseInt(a.slice(k, k + 2), 16) - parseInt(b.slice(k, k + 2), 16)), 0) < 120;
  const measured = (site.logo_colors ?? []).filter((m) => m.share >= 0.08);
  if (colors.length && measured.length && !measured.some((m) => near(m.hex, colors[0]))) colors = [measured[0].hex, ...colors];
  return {
    website: site.url,
    name: clip(out?.name, 60) || clip(site.site_name, 60) || clip(site.title, 60) || site.host,
    about: clip(out?.about, 400), slogan: clip(out?.slogan, 120), mission: clip(out?.mission, 400), brief: clipText(out?.brief, 6000),
    brand: { colors: [...new Set(colors)].slice(0, 4), voice: clip(out?.voice, 200) },
    language: cleanLanguage(out?.language),
    crew,
  };
}

/** What was read from a site → a draft vorld (see cleanDesign). Needs the quick-thinking model (Settings > Voice and web). */
export async function designVorld(site, { home, packs, mode = 'village', allowPrivate = false, fetchImpl } = {}) {
  const [logo, share] = await Promise.all([site.logo_image ?? fetchImage(site.logo, { allowPrivate }), site.image && site.image !== site.logo ? fetchImage(site.image, { allowPrivate }) : null]);
  const logoColors = logo ? logoPalette(logo.data) : [], shareColors = share ? logoPalette(share.data) : [];
  const images = [logo, share].filter(Boolean);
  // a model now and then answers with no usable crew (or half a JSON): one more try before giving up
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await askJson({ system: systemFor(mode), prompt: promptFor(site, logoColors, shareColors), schema: schemaFor(mode), images, timeoutMs: 120_000, temperature: 0.6 }, { home, packs, ...(fetchImpl ? { fetchImpl } : {}) });
      return cleanDesign(out, { ...site, logo_colors: logoColors, share_colors: shareColors });
    } catch (e) { last = e; if (e?.status === 401 || e?.status === 503) throw e; }
  }
  throw last;
}
