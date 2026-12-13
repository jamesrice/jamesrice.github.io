import blogEntries from './blogs.json';

export type ChapterId = 'identity' | 'origin' | 'ventures' | 'fragments' | 'lab' | 'connect';

export interface ChapterMeta {
  id: ChapterId;
  indexLabel: string;
  navLabel: string;
  relicName: string;
  fallbackGradient: string;
}

export interface VentureEntry {
  id: string;
  shortName?: string;
  name: string;
  role: string;
  period: string;
  summary: string;
  href?: string;
  hrefLabel?: string;
}

export interface FragmentEntry {
  id: string;
  title: string;
  topic: string;
  date: string;
  location: string;
  href: string;
  embedSrc?: string;
  embedInPagePdf?: boolean;
  blogSlug?: string;
  subtitle?: string;
  readTime?: string;
  heroImage?: string;
  format: string;
}

export interface LabGallerySlide {
  id: string;
  title: string;
  caption: string;
  imageSrc: string;
  /** CSS object-position keeping the primary subject cleanly framed on compact vertical screens. */
  focalPoint?: string;
}

export interface LabArtifact {
  id: string;
  shortTitle: string;
  title: string;
  year?: string;
  summary: string;
  href?: string;
  hrefLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  previewSrc?: string;
  previewPosition?: string;
  previewFit?: 'cover' | 'contain';
  gallery?: ReadonlyArray<LabGallerySlide>;
}

export const CHAPTERS: ReadonlyArray<ChapterMeta> = [
  {
    id: 'identity',
    indexLabel: '01',
    navLabel: 'Identity',
    relicName: 'Cobalt Obsidian',
    fallbackGradient:
      'radial-gradient(ellipse 62% 62% at 68% 48%, #18243c 0%, #171c26 48%, #06080c 100%)',
  },
  {
    id: 'origin',
    indexLabel: '02',
    navLabel: 'Origin',
    relicName: 'Abyssal Jellyfish',
    fallbackGradient:
      'linear-gradient(180deg, #020304 0%, #040608 32%, #0c222b 42%, #06141a 72%, #010305 100%)',
  },
  {
    id: 'lab',
    indexLabel: '03',
    navLabel: 'Lab',
    relicName: 'Chromatic Echo Matrix',
    fallbackGradient:
      'radial-gradient(ellipse 60% 60% at 68% 48%, #380812 0%, #0a1820 48%, #060408 100%)',
  },
  {
    id: 'ventures',
    indexLabel: '04',
    navLabel: 'Ventures',
    relicName: 'Symbiotic Flora',
    fallbackGradient:
      'radial-gradient(ellipse 62% 62% at 68% 48%, #282f22 0%, #191c1b 50%, #070808 100%)',
  },
  {
    id: 'fragments',
    indexLabel: '05',
    navLabel: 'Fragments',
    relicName: 'Fibrous Glacial Ridge',
    fallbackGradient:
      'radial-gradient(ellipse 60% 60% at 68% 48%, #103144 0%, #12192e 48%, #070610 100%)',
  },
  {
    id: 'connect',
    indexLabel: '06',
    navLabel: 'Connect',
    relicName: 'Liquid Mercury Fold',
    fallbackGradient:
      'radial-gradient(ellipse 60% 60% at 68% 48%, #143042 0%, #0e1c2b 48%, #05070c 100%)',
  },
];

export const ORIGIN_PARAGRAPHS: ReadonlyArray<string> = [
  'Born the summer Atari shipped Pong and raised on a farm in southern Idaho — where nothing waits for your feelings and a fence built crooked judges you for forty years. Without television, my education in brand came from business reply cards in magazines, Sharper Image and L.L.Bean catalogs, and an Apple /// computer running Zork between milking cows and irrigating fields.',
  'Since 1994, when a 14.4 modem screamed across a phone line in Boise, I have been immersed in digital craft. Six credits shy of a critical theory MFA at Boise State, the web browser Cello arrived; I founded Mediaphex and then Wirestone, building a top-20 U.S. interactive firm later acquired by Accenture. Somewhere along the way I moved from maker to leader — building digital creative firms designed to work for the people who work for them.',
  'The reigning posture of the AI era is the apology. The machines are not the threat — the threat is building the most powerful creative apparatus in history and using it to generate slightly faster mediocrity. Let Humans Reign is not a slogan; it is a demand that we stop auditioning for our own replacement. The console cowboy jacks in to steer, never to be controlled.',
];

export const CARES =
  'Small business, generative AI, democracy, oceans & whales, mountains, water, and family.';

/** Active companies, investments, and leadership roles (databot & Microdose ahead of Tribe Global; Lagoon last). */
export const VENTURES: ReadonlyArray<VentureEntry> = [
  {
    id: 'fiction-tribe',
    shortName: 'Fiction Tribe',
    name: 'Fiction Tribe™',
    role: 'CEO & Co-Founder',
    period: 'From Dec 2011',
    summary:
      'Fiction Tribe is a frontier creative studio directing AI for brand storytelling, digital campaigns, and agentic workflows. The future arrives fast, and we are experts at guiding companies through rapidly shifting terrain so they are built to win tomorrow.',
    href: 'https://fictiontribe.com',
    hrefLabel: 'fictiontribe.com',
  },
  {
    id: 'leviathan',
    shortName: 'Leviathan',
    name: 'Leviathan Systems',
    role: 'Investor & Commercial Strategy Director',
    period: 'From Jan 2026',
    summary:
      'Building a shore-based marine intelligence network using edge computing and thermal + visual imaging to detect, analyze, and correlate marine mammal activity, research data, entanglements, and vessel movements in real time.',
    href: 'https://leviathansystems.ai',
    hrefLabel: 'leviathansystems.ai',
  },
  {
    id: 'databot',
    shortName: 'databot',
    name: 'databot™',
    role: 'Investor',
    period: 'From June 2023',
    summary:
      'Early-stage educational technology company behind a compact 16-sensor STEM & STEAM hardware platform — streaming real-time physical data for coding, robotics, science labs, and hands-on AI discovery.',
    href: 'https://databot.us.com',
    hrefLabel: 'databot.us.com',
  },
  {
    id: 'microdose',
    shortName: 'Microdose',
    name: 'Microdose',
    role: 'Investor',
    period: 'From Nov 2021',
    summary:
      'Early-stage CPG brand crafting efficacy-first, low-dose cannabinoid and botanical products built to open hearts and minds to alternative means of health and play.',
    href: 'https://microdose.com',
    hrefLabel: 'microdose.com',
  },
  {
    id: 'tribe-global',
    shortName: 'Tribe Global',
    name: 'Tribe Global',
    role: 'Board Member',
    period: 'From 2018',
    summary:
      'An international network of like-minded independent creative and communications agencies sharing culture, learning, and cross-border collaboration to deliver business advantage for clients worldwide.',
    href: 'https://wearetribeglobal.com',
    hrefLabel: 'wearetribeglobal.com',
  },
  {
    id: 'ideba',
    shortName: 'Ideba',
    name: 'Ideba',
    role: 'Chief Digital Officer',
    period: 'From Nov 2011',
    summary:
      'Guiding digital strategy for a customer research firm, turning insights into action.',
    href: 'https://idebamarketing.com',
    hrefLabel: 'idebamarketing.com',
  },
  {
    id: 'lagoon',
    shortName: 'Lagoon',
    name: 'Lagoon',
    role: 'Co-Founder',
    period: 'From Sep 2022',
    summary:
      'Extending every screen — digital signage, websites, marquees, and executive presentations — into frictionless, personalized interactive mobile experiences spanning AR, avatars, and gamification.',
    href: 'https://lagoonlive.com',
    hrefLabel: 'lagoonlive.com',
  },
];

/** Earlier career leadership & founding history (1994–2015). */
export const CAREER_HISTORY: ReadonlyArray<VentureEntry> = [
  {
    id: 'mediaphex',
    name: 'Mediaphex',
    role: 'Founder',
    period: '1994 – 1999',
    summary:
      'One of the earliest interactive web creative firms in the United States, founded in Boise the year Cello, HoTMetaL, and Netscape turned critical theory into interactive craft.',
  },
  {
    id: 'wirestone',
    name: 'Wirestone',
    role: 'Founder / Chief Creative Officer',
    period: '1999 – 2003',
    summary:
      'Built a top-20 U.S. interactive firm on a multi-city collaborative model, raised $20M in venture capital, and watched it later acquired by Accenture. Named Idaho Business Journal 40 Under 40 (1998).',
  },
  {
    id: 'ascentium',
    name: 'Ascentium',
    role: 'Partner / Creative Director, Digital Experience Strategy',
    period: '2007 – 2011',
    summary:
      'Partnered with strong creative and technical teams to lead digital experience strategy and enterprise brand work.',
  },
  {
    id: 'cmd',
    name: 'CMD',
    role: 'Creative Director',
    period: '2003 – 2005',
    summary:
      'Headed the interactive discipline for an integrated agency in Portland — leading pitches, digital wins, and cross-disciplinary creative teams.',
  },
  {
    id: 'oliver-russell',
    name: 'Oliver Russell',
    role: 'Brand Strategy Director',
    period: '2005 – 2007',
    summary:
      'Built a Portland satellite office focused on digital strategy and experience for a boutique, highly creative brand agency.',
  },
  {
    id: 'gravity-zero',
    name: 'Gravity Zero',
    role: 'Global Creative Director',
    period: '2011 – 2015',
    summary:
      'Directed global creative work and cross-border digital collaboration with teams based in Pune, India.',
  },
];

/** Academic foundations & AI executive education (dedicated tab). */
export const EDUCATION: ReadonlyArray<VentureEntry> = [
  {
    id: 'mit-sloan',
    shortName: 'MIT Sloan',
    name: 'MIT Sloan School of Management',
    role: 'Artificial Intelligence: Implications for Business Strategy',
    period: '2018 – 2020',
    summary:
      'Executive study focused on AI business strategy, organizational transformation, and applied machine intelligence.',
  },
  {
    id: 'helsinki',
    shortName: 'Univ. of Helsinki',
    name: 'University of Helsinki',
    role: 'Elements of AI',
    period: '2018',
    summary:
      'Foundational machine learning, probabilistic reasoning, and applied artificial intelligence certification.',
  },
  {
    id: 'boise-state',
    shortName: 'Boise State',
    name: 'Boise State University',
    role: 'MFA Coursework — Cultural Studies & Critical Theory',
    period: '1994 – 1995',
    summary:
      'Absorbed postmodern theory and cultural analysis six credits shy of a completed thesis — pulled away by the arrival of the early web and founding Mediaphex.',
  },
  {
    id: 'college-of-idaho',
    shortName: 'College of Idaho',
    name: 'The College of Idaho',
    role: 'BA — English Literature, Computer Science & Theater',
    period: '1991 – 1994',
    summary:
      'Editor of the college newspaper (2 years), Dean’s List, Program Council Director, Founder of the College Literary Journal, and proud member of no fraternity.',
  },
  {
    id: 'phillips-academy',
    shortName: 'Phillips Academy',
    name: 'Phillips Academy Andover',
    role: 'High School',
    period: '1990 – 1991',
    summary:
      'Foundational year at Andover bridging Idaho farm life with literature, debate, and independent inquiry.',
  },
  {
    id: 'camas-county',
    shortName: 'Camas County HS',
    name: 'Camas County High School',
    role: 'High School — Fairfield, Idaho',
    period: '1986 – 1990',
    summary:
      'Mile-high southern Idaho roots — farm work, independent curiosity, and early Apple /// computing before leaving for Andover.',
  },
];

/** Core perspectives, field decks, and practitioner resources ("Fragments"). */
const CORE_FRAGMENTS: ReadonlyArray<FragmentEntry> = [
  {
    id: 'hyper-imagination',
    title: 'Unlock Hyper Imagination',
    topic:
      'How do you stay humanly dangerous in a system built to average you out? Reframing creative taste and leadership for the AI era.',
    date: 'June 2023',
    location: 'Mexico City, MX',
    href: '/assets/pdf/unlock_hyper_imagination.pdf',
    embedInPagePdf: true,
    format: 'Field Deck',
  },
  {
    id: 'post-creative',
    title: 'Imagination for a Post-Creative World',
    topic:
      'Why generative AI demands stronger human judgment, sharper stories, and creative velocity — Let Humans Reign.',
    date: 'May 2023',
    location: 'Copenhagen, DK',
    href: '/assets/pdf/imagine_prompting.pdf',
    embedInPagePdf: true,
    format: 'Field Deck',
  },
  {
    id: 'future-brand',
    title: 'Build a 10X Future Brand',
    topic:
      'Building resilient, experiential brands across emerging spatial and digital networks.',
    date: 'April 2022',
    location: 'Dubai, UAE',
    href: 'https://docs.google.com/presentation/d/e/2PACX-1vQC9C3HeWy7i2bf1m9SLcHkeeRy5S9B9FBgo3y8SCTFdk_vxuQVJgfNAxMcald5TRBhuPjFIElMV9-D/pub?start=true&loop=true&delayms=10000&slide=id.p1',
    format: 'Deck',
  },
  {
    id: 'aaia-resources',
    title: 'Applied AI Association — Field Resources',
    topic:
      'Curated tools, prompts, Unlock Mini edition, and creative AI workflows built for practitioners.',
    date: 'June 2025',
    location: 'Portland, OR',
    href: '/resources/',
    format: 'Field Notes',
  },
];

/** Automated blog articles published to backlands.com/blogs via content/blogs/*.md -> src/data/blogs.json. */
export const BLOG_FRAGMENTS: ReadonlyArray<FragmentEntry> = (
  blogEntries as ReadonlyArray<Partial<FragmentEntry> & { slug?: string }>
).map((entry, idx) => {
  const slug = entry.slug ?? entry.id ?? `blog-${idx + 1}`;
  return {
    id: entry.id ?? slug,
    blogSlug: slug,
    title: entry.title ?? 'Untitled Dispatch',
    subtitle: entry.subtitle,
    topic: entry.topic ?? entry.subtitle ?? '',
    date: entry.date ?? '',
    readTime: entry.readTime,
    location: entry.location ?? 'Backlands',
    href: entry.href ?? `/blogs/${slug}/`,
    heroImage: entry.heroImage,
    format: entry.format ?? 'Blog',
  };
});

export const FRAGMENTS: ReadonlyArray<FragmentEntry> = [...BLOG_FRAGMENTS, ...CORE_FRAGMENTS];

export const UNLOCK_MINI_FRAGMENT: FragmentEntry = {
  id: 'unlock-mini',
  title: 'Unlock Mini — Field Edition',
  topic: 'Compact edition of Unlock Hyper Imagination.',
  date: '2025',
  location: 'Portland, OR',
  href: '/assets/pdf/unlock-mini.pdf',
  embedInPagePdf: true,
  format: 'PDF',
};

/** Lab -> Play (first tab): Low Cortisol & Cyberpunk Cards at top, followed by Generative Studies, Leathercraft, Dystopia NFT, and Facer. */
export const LAB_PLAY: ReadonlyArray<LabArtifact> = [
  {
    id: 'cortisol',
    shortTitle: 'Low Cortisol',
    title: 'Low Cortisol — Sensory Playground',
    summary:
      'Interactive calm-technology browser playground combining tactile botanical physics, optical shaders, and generative ambient sound.',
    href: 'https://cortisol.backlands.com',
    hrefLabel: 'cortisol.backlands.com',
    secondaryHref: 'https://github.com/jamesrice/low-cortisol',
    secondaryLabel: 'GitHub',
    previewSrc: '/assets/img/lab/cortisol.jpg',
    previewPosition: '50% 48%',
  },
  {
    id: 'cyberpunk-cards',
    shortTitle: 'Cyberpunk Cards',
    title: 'Cyberpunk Trading Cards',
    summary:
      'Generate bespoke cyberpunk trading cards from your photo — complete with invented archetypes, cybernetic lore, and studio portraits.',
    href: 'https://cyberpunk.backlands.com/',
    hrefLabel: 'cyberpunk.backlands.com',
    previewSrc: '/assets/img/lab/cyberpunk-cards.jpg',
    previewPosition: '50% 42%',
  },
  {
    id: 'generative-studies',
    shortTitle: 'Generative Studies',
    title: 'Generative Photography & Studies',
    summary:
      'Visual prompt explorations from the Backlands generative photography archive.',
    gallery: [
      {
        id: 'mj-12',
        title: 'Melted Red Ice',
        caption:
          'Shot from above, a party costume woman in water with her face and open eyes covered by melted red ice, high fashion photo shoot, rotated angle, experimental filmmaking, 50mm lens, twilight, split toning.',
        imageSrc: '/assets/img/12.jpg',
        focalPoint: '50% 48%',
      },
      {
        id: 'mj-13',
        title: 'Crimson Booth Glass',
        caption:
          'Cinematic photography, a luxury fashion campaign with leather outfits, three models destroying a British red phone booth, shattered glass, raw emotion, 35mm, natural film grain.',
        imageSrc: '/assets/img/13.jpg',
        focalPoint: '52% 42%',
      },
      {
        id: 'mj-14',
        title: 'Desert Dust Thunder',
        caption:
          'Candid paparazzi-style capture at a desert trophy truck show with race vehicles in the background, shot on a Hasselblad medium format camera.',
        imageSrc: '/assets/img/14.jpg',
        focalPoint: '65% 42%',
      },
      {
        id: 'mj-15',
        title: 'Polaroid Chrome Ghost',
        caption:
          'Vintage polaroid image of a slinky cyborg with big antennas, candid upper-body editorial capture.',
        imageSrc: '/assets/img/15.jpg',
        focalPoint: '50% 42%',
      },
      {
        id: 'mj-16',
        title: 'Obsidian Glass Whisper',
        caption:
          'Macro study of glossy black lips framed by fractured crystal shards and suspended droplets under stark glacial lighting.',
        imageSrc: '/assets/img/16.jpg',
        focalPoint: '50% 50%',
      },
      {
        id: 'mj-17',
        title: 'Rust & Ember Grace',
        caption:
          'Editorial portrait in rust-stained linen amidst skeletal sun-bleached cars and drifting dust haze.',
        imageSrc: '/assets/img/17.jpg',
        focalPoint: '50% 18%',
      },
      {
        id: 'study-01',
        title: 'Suburban Kaiju Drift',
        caption:
          'Golden-hour brick terrace where a towering spotted inflatable sea monster looms behind a crawling infant on rain-slick paving stones.',
        imageSrc: '/assets/img/studies/study-01.jpg',
        focalPoint: '50% 56%',
      },
      {
        id: 'study-02',
        title: 'Midnight Tub Noir',
        caption:
          'High-contrast monochrome film still of a tailored blonde reader perched on a vintage clawfoot bathtub beneath patterned wallpaper.',
        imageSrc: '/assets/img/studies/study-02.jpg',
        focalPoint: '60% 28%',
      },
      {
        id: 'study-03',
        title: 'Cold Wire Alibi',
        caption:
          'Wide-angle cyan-noir table scene with oversized sunglasses, coiled landline receiver, and a cool observer watching across the lacquer bar.',
        imageSrc: '/assets/img/studies/study-03.jpg',
        focalPoint: '50% 36%',
      },
      {
        id: 'study-04',
        title: 'Cobalt Shadow Chorus',
        caption:
          'Split cobalt and chartreuse studio projection framing eyes behind parted fingers and three stark silhouette profiles.',
        imageSrc: '/assets/img/studies/study-04.jpg',
        focalPoint: '50% 42%',
      },
      {
        id: 'study-05',
        title: 'Fever Dream Recess',
        caption:
          'Surreal editorial close-up of an astonished schoolgirl framed by floral-crowned mascots offering vivid cartoon brain sculptures.',
        imageSrc: '/assets/img/studies/study-05.jpg',
        focalPoint: '50% 38%',
      },
      {
        id: 'study-06',
        title: 'Crimson Signal Fracture',
        caption:
          'Studio portrait sheared by incandescent crimson horizontal scan-bars and analog telemetry distortion.',
        imageSrc: '/assets/img/studies/study-06.jpg',
        focalPoint: '50% 38%',
      },
      {
        id: 'study-07',
        title: 'Scarlet Torch Procession',
        caption:
          'Velvet-crimson mitered figures in porcelain tear-stained masks bearing iron torches through a misty European square.',
        imageSrc: '/assets/img/studies/study-07.jpg',
        focalPoint: '50% 34%',
      },
      {
        id: 'study-08',
        title: 'Tile & Smoke Syndicate',
        caption:
          'Teal-drenched tiled chamber portrait in sharp pinstripes and wide-brim fedora with cigarette smoke curling upward.',
        imageSrc: '/assets/img/studies/study-08.jpg',
        focalPoint: '50% 24%',
      },
      {
        id: 'study-09',
        title: 'Gauze & Silence',
        caption:
          'Stark chiaroscuro beauty macro bound in textured white gauze strips leaving a single cool gaze and parted lips exposed.',
        imageSrc: '/assets/img/studies/study-09.jpg',
        focalPoint: '50% 44%',
      },
    ],
  },
  {
    id: 'matrix',
    shortTitle: 'Matrix',
    title: 'The Matrix — Retro Arcade',
    summary:
      'Phosphor-green CRT browser arcade experiment — pixel bullet-time subway showdowns, agent duels, and nostalgic 8-bit energy.',
    href: 'https://matrix.backlands.com/',
    hrefLabel: 'matrix.backlands.com',
    previewSrc: '/assets/img/lab/matrix.jpg',
    previewPosition: '50% 50%',
    previewFit: 'contain',
  },
  {
    id: 'leathercraft',
    shortTitle: 'Leathercraft',
    title: 'Handmade Leathercraft Templates',
    summary:
      'Original cut patterns for handmade leather goods — including AirPod Pro cases on Cricut Design Space and an open Rodeo Wallet SVG pattern hosted here on Backlands.',
    href: 'https://design.cricut.com/#/landing/profile/5a9782d6af0f733e26781e64',
    hrefLabel: 'Cricut Design Space',
    secondaryHref: '/assets/rodeo-wallet-pattern.svg',
    secondaryLabel: 'Rodeo Wallet SVG',
    previewSrc: '/assets/img/lab/leathercraft.svg',
    previewPosition: '50% 50%',
  },
  {
    id: 'dystopia-nft',
    shortTitle: 'Dystopia NFT',
    title: 'Dystopia — Generative Variant Editions',
    summary:
      'First experiment with generative, composite, and variant-layer art — 9 editions printed on canvas alongside on-chain OpenSea editions.',
    href: 'https://opensea.io/jamesrice',
    hrefLabel: 'OpenSea Gallery',
    previewSrc: '/assets/img/lab/dystopia-nft.jpg',
    previewPosition: '50% 22%',
  },
  {
    id: 'facer',
    shortTitle: 'Facer',
    title: 'Facer — Smartwatch Dial Studies',
    summary:
      'Custom watch-face typography, minimal complications, and ambient kinetic dial experiments published in 2017.',
    href: 'https://www.facer.io/u/jamesrice',
    hrefLabel: 'Facer Watch Designs',
    previewSrc: '/assets/img/lab/facer.png',
    previewPosition: '50% 50%',
    previewFit: 'contain',
  },
];

/** Lab -> Work (second tab): velocity experiments & brand intelligence tools. */
export const LAB_WORK: ReadonlyArray<LabArtifact> = [
  {
    id: 'cloud-audit',
    shortTitle: 'Cloud Audit',
    title: 'Cloud Marketplace Audit',
    summary:
      'Audits enterprise software presence across AWS, Microsoft Azure, and Google Cloud marketplaces — exposing pricing walls, cross-cloud gaps, and agentic procurement blockers.',
    href: 'https://cloudaudit.fictiontribe.com',
    hrefLabel: 'cloudaudit.fictiontribe.com',
    previewSrc: '/assets/img/lab/cloud-audit.jpg',
    previewPosition: '4% 6%',
  },
  {
    id: 'teardown',
    shortTitle: 'Teardown',
    title: 'Teardown — AI Answer Engine Audit',
    summary:
      'Asks AI answer engines your buyers’ real questions to expose who gets cited, what narratives win, and where your brand disappears.',
    href: 'https://teardown.fictiontribe.com',
    hrefLabel: 'teardown.fictiontribe.com',
    previewSrc: '/assets/img/lab/teardown.jpg',
    previewPosition: '6% 8%',
  },
  {
    id: 'glyphforge',
    shortTitle: 'Glyphforge',
    title: 'Glyphforge — Icon System Explorer',
    summary:
      'Describe a business and generate a complete branded icon system — three style directions, an 18-mark set, live customization, and instant SVG + PNG downloads.',
    href: 'https://glyphforge.fictiontribe.com',
    hrefLabel: 'glyphforge.fictiontribe.com',
    previewSrc: '/assets/img/lab/glyphforge.jpg',
    previewPosition: '5% 8%',
  },
  {
    id: 'shotcaller',
    shortTitle: 'Shotcaller',
    title: 'Shotcaller — Ad Concepts, Cast Fast',
    summary:
      'Hand Shotcaller one sentence and it comes back moving: a :15 or :30 brand ad concept complete with Seedance and Veo video generation prompts.',
    href: 'https://shotcaller.fictiontribe.com',
    hrefLabel: 'shotcaller.fictiontribe.com',
    previewSrc: '/assets/img/lab/shotcaller.jpg',
    previewPosition: '6% 8%',
  },
  {
    id: 'shotvault',
    shortTitle: 'ShotVault',
    title: 'ShotVault — Camera Movement Reference',
    summary:
      'A field guide for directing camera movements with prompting — 46 shots, ready-to-run prompts, and a per-shot builder tailored around your subject.',
    href: 'https://shotvault.fictiontribe.com',
    hrefLabel: 'shotvault.fictiontribe.com',
    previewSrc: '/assets/img/lab/shotvault.jpg',
    previewPosition: '5% 8%',
  },
  {
    id: 'imagology',
    shortTitle: 'Imagology',
    title: 'Imagology — Film Photography Prompt Builder',
    summary:
      'Visual prompting workbench built as a live example of custom, brand-controlled photographic image generation.',
    href: 'https://imagology.fictiontribe.com',
    hrefLabel: 'imagology.fictiontribe.com',
    previewSrc: '/assets/img/lab/imagology.jpg',
    previewPosition: '50% 24%',
  },
  {
    id: 'stitchbox',
    shortTitle: 'StitchBox',
    title: 'StitchBox — Design DNA & Style Synthesizer',
    summary:
      'Extract, organize, and synthesize website design DNA — instant visual deconstruction, style blending, and reusable design asset repositories.',
    href: 'https://stitchbox.fictiontribe.com',
    hrefLabel: 'stitchbox.fictiontribe.com',
    previewSrc: '/assets/img/lab/stitchbox.jpg',
    previewPosition: '4% 6%',
  },
];

export const CONTACT_INFO = {
  email: 'james@fictiontribe.com',
  phone: '+1 503-734-6474',
  phoneHref: 'tel:+15037346474',
  addressLine1: '350 SE Mill St. #8',
  addressLine2: 'Portland, Oregon 97214',
  primaryLinks: [
    { label: 'Fiction Tribe', href: 'https://fictiontribe.com' },
    { label: 'Velocity', href: 'https://velocity.fictiontribe.com' },
  ],
  socialLinks: [
    { label: 'GitHub', href: 'https://www.github.com/jamesrice' },
    { label: 'TikTok', href: 'https://www.tiktok.com/@jamesricepdx' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/jamesrice/' },
  ],
};
