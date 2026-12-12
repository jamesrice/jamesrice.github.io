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
  embedSrc: string;
  format: string;
}

export interface LabGallerySlide {
  id: string;
  title: string;
  caption: string;
  imageSrc: string;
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
  gallery?: ReadonlyArray<LabGallerySlide>;
}

export const CHAPTERS: ReadonlyArray<ChapterMeta> = [
  {
    id: 'identity',
    indexLabel: '01',
    navLabel: 'Identity',
    relicName: 'Luminous Nebula Bloom',
    fallbackGradient:
      'radial-gradient(ellipse 60% 60% at 68% 48%, #341c0d 0%, #0f1a2e 48%, #050509 100%)',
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
    relicName: 'Stippled Silk-Wave',
    fallbackGradient:
      'radial-gradient(ellipse 60% 60% at 68% 48%, #3a103a 0%, #12163b 48%, #050611 100%)',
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
  'Born the summer Atari shipped Pong and raised on a farm in southern Idaho — where nothing waits for your feelings and a fence built crooked judges you for forty years. Without television, my education in brand came from business reply cards in magazines, Sharper Image and L.L.Bean catalogs, and an Apple /// computer running Zork between milking cows.',
  'Since 1994, when a 14.4 modem screamed across a phone line in Boise, I have been immersed in digital craft. Six credits shy of a critical theory MFA at Boise State, the web browser Cello arrived; I founded Mediaphex (1994–1999) and then Wirestone (1999–2003), building a top-20 U.S. interactive firm later acquired by Accenture. Somewhere along the way I moved from maker to leader — building digital creative firms designed to work for the people who work for them.',
  'The reigning posture of the AI era is the apology. The machines are not the threat — the threat is building the most powerful creative apparatus in history and using it to generate slightly faster mediocrity. Let Humans Reign is not a slogan; it is a demand that we stop auditioning for our own replacement. The console cowboy jacks in to steer, never to be controlled.',
];

export const CARES =
  'Small business, generative AI, democracy, oceans & whales, mountains, water, and family.';

/** Active companies, investments, and leadership roles (ordered explicitly by priority). */
export const VENTURES: ReadonlyArray<VentureEntry> = [
  {
    id: 'fiction-tribe',
    shortName: 'Fiction Tribe',
    name: 'Fiction Tribe',
    role: 'CEO & Co-Founder',
    period: 'From Dec 2011',
    summary:
      'AI can give you thousands of answers, but still requires human imagination to guide it. Leading a frontier creative studio directing AI for brand storytelling, digital campaigns, and agentic workflows.',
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
    id: 'databot',
    shortName: 'databot',
    name: 'databot™',
    role: 'Investor',
    period: 'From 2023',
    summary:
      'Early-stage educational technology company behind a compact 16-sensor STEM & STEAM hardware platform — streaming real-time physical data for coding, robotics, science labs, and hands-on AI discovery.',
    href: 'https://databot.us.com',
    hrefLabel: 'databot.us.com',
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
    id: 'microdose',
    shortName: 'Microdose',
    name: 'Microdose',
    role: 'Investor',
    period: 'From Jan 2022',
    summary:
      'Early-stage CPG brand crafting efficacy-first, low-dose cannabinoid and botanical products built to open hearts and minds to alternative means of health and play.',
    href: 'https://microdose.com',
    hrefLabel: 'microdose.com',
  },
];

/** Earlier career leadership & founding history in chronological order (1994 -> 2015). */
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
    id: 'cmd-oliver',
    shortName: 'CMD · Oliver Russell',
    name: 'CMD & Oliver Russell',
    role: 'Creative Director & Brand Strategy Director',
    period: '2003 – 2007',
    summary:
      'Headed the interactive discipline at CMD in Portland (2003–05), then built a digital satellite office for boutique brand agency Oliver Russell (2005–07).',
  },
  {
    id: 'art-institutes',
    shortName: 'Art Institutes',
    name: 'The Art Institutes',
    role: 'Instructor — UX Design (WDIM241)',
    period: '2006 – 2009',
    summary:
      'Taught fall and spring courses in Introduction to User Experience Design in Portland alongside studio leadership.',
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

/** Perspectives, frameworks, field notes, and case studies ("Fragments") — embedded full-window on click. */
export const FRAGMENTS: ReadonlyArray<FragmentEntry> = [
  {
    id: 'hyper-imagination',
    title: 'Unlock Hyper Imagination',
    topic:
      'How do you stay humanly dangerous in a system built to average you out? Reframing creative taste and leadership for the AI era.',
    date: 'June 2023',
    location: 'Mexico City, MX',
    href: '/assets/pdf/unlock_hyper_imagination.pdf',
    embedSrc: '/assets/pdf/unlock_hyper_imagination.pdf#view=FitH',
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
    embedSrc: '/assets/pdf/imagine_prompting.pdf#view=FitH',
    format: 'Field Deck',
  },
  {
    id: 'future-brand',
    title: 'Build a 10X Future Brand',
    topic:
      'Building resilient, experiential brands across emerging spatial and digital networks.',
    date: 'April 2022',
    location: 'Dubai, UAE',
    href: 'https://bit.ly/10xfuturebrand',
    embedSrc:
      'https://docs.google.com/presentation/d/e/2PACX-1vQC9C3HeWy7i2bf1m9SLcHkeeRy5S9B9FBgo3y8SCTFdk_vxuQVJgfNAxMcald5TRBhuPjFIElMV9-D/embed?start=false&loop=false&delayms=5000',
    format: 'Deck',
  },
  {
    id: 'comcast',
    title: 'Comcast — Internet Security Case Study',
    topic:
      'Creative direction and brand storytelling demystifying consumer network security.',
    date: 'Oct 2022',
    location: 'Portland, OR',
    href: 'https://vimeo.com/771865058/f7dfccbad6',
    embedSrc:
      'https://player.vimeo.com/video/771865058?h=f7dfccbad6&autoplay=1&title=0&byline=0&portrait=0',
    format: 'Case Study',
  },
  {
    id: 'aaia-resources',
    title: 'Applied AI Association — Field Resources',
    topic:
      'Curated tools, prompts, Unlock Mini edition, and creative AI workflows built for practitioners.',
    date: 'June 2025',
    location: 'Portland, OR',
    href: '/resources/',
    embedSrc: '/resources/',
    format: 'Field Notes',
  },
];

export const UNLOCK_MINI_FRAGMENT: FragmentEntry = {
  id: 'unlock-mini',
  title: 'Unlock Mini — Field Edition',
  topic: 'Compact edition of Unlock Hyper Imagination.',
  date: '2025',
  location: 'Portland, OR',
  href: '/assets/pdf/unlock-mini.pdf',
  embedSrc: '/assets/pdf/unlock-mini.pdf#view=FitH',
  format: 'PDF',
};

/** Lab -> Digital: Low Cortisol first, Cloud Audit second, Teardown third, then velocity tools. */
export const LAB_DIGITAL: ReadonlyArray<LabArtifact> = [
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
  },
  {
    id: 'cloud-audit',
    shortTitle: 'Cloud Audit',
    title: 'Cloud Marketplace Audit',
    summary:
      'Audits enterprise software presence across AWS, Microsoft Azure, and Google Cloud marketplaces — exposing pricing walls, cross-cloud gaps, and agentic procurement blockers.',
    href: 'https://cloudaudit.fictiontribe.com',
    hrefLabel: 'cloudaudit.fictiontribe.com',
  },
  {
    id: 'teardown',
    shortTitle: 'Teardown',
    title: 'Teardown — AI Answer Engine Audit',
    summary:
      'Asks AI answer engines your buyers’ real questions to expose who gets cited, what narratives win, and where your brand disappears.',
    href: 'https://teardown.fictiontribe.com',
    hrefLabel: 'teardown.fictiontribe.com',
  },
  {
    id: 'cyberpunk-cards',
    shortTitle: 'Cyberpunk Cards',
    title: 'Cyberpunk Trading Cards',
    summary:
      'Generate bespoke cyberpunk trading cards from your photo — complete with invented archetypes, cybernetic lore, and studio portraits.',
    href: 'https://cyberpunk-trading-cards.pages.dev/',
    hrefLabel: 'cyberpunk-trading-cards.pages.dev',
  },
  {
    id: 'glyphforge',
    shortTitle: 'Glyphforge',
    title: 'Glyphforge — Icon System Explorer',
    summary:
      'Describe a business and generate a complete branded icon system — three style directions, an 18-mark set, live customization, and instant SVG + PNG downloads.',
    href: 'https://glyphforge.fictiontribe.com',
    hrefLabel: 'glyphforge.fictiontribe.com',
  },
  {
    id: 'shotcaller',
    shortTitle: 'Shotcaller',
    title: 'Shotcaller — Ad Concepts, Cast Fast',
    summary:
      'Hand Shotcaller one sentence and it comes back moving: a :15 or :30 brand ad concept complete with Seedance and Veo video generation prompts.',
    href: 'https://shotcaller.fictiontribe.com',
    hrefLabel: 'shotcaller.fictiontribe.com',
  },
  {
    id: 'shotvault',
    shortTitle: 'ShotVault',
    title: 'ShotVault — Camera Movement Reference',
    summary:
      'A field guide for directing camera movements with prompting — 46 shots, ready-to-run prompts, and a per-shot builder tailored around your subject.',
    href: 'https://shotvault.fictiontribe.com',
    hrefLabel: 'shotvault.fictiontribe.com',
  },
  {
    id: 'imagology',
    shortTitle: 'Imagology',
    title: 'Imagology — Film Photography Prompt Builder',
    summary:
      'Visual prompting workbench built as a live example of custom, brand-controlled photographic image generation.',
    href: 'https://imagology.fictiontribe.com',
    hrefLabel: 'imagology.fictiontribe.com',
  },
  {
    id: 'stitchbox',
    shortTitle: 'StitchBox',
    title: 'StitchBox — Design DNA & Style Synthesizer',
    summary:
      'Extract, organize, and synthesize website design DNA — instant visual deconstruction, style blending, and reusable design asset repositories.',
    href: 'https://stitchbox.fictiontribe.com',
    hrefLabel: 'stitchbox.fictiontribe.com',
  },
];

/** Lab -> Play: Generative Studies first, followed by Leathercraft, Dystopia NFT, and Facer. */
export const LAB_PLAY: ReadonlyArray<LabArtifact> = [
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
      },
      {
        id: 'mj-13',
        title: 'Crimson Booth Glass',
        caption:
          'Cinematic photography, a luxury fashion campaign with leather outfits, three models destroying a British red phone booth, shattered glass, raw emotion, 35mm, natural film grain.',
        imageSrc: '/assets/img/13.jpg',
      },
      {
        id: 'mj-14',
        title: 'Desert Dust Thunder',
        caption:
          'Candid paparazzi-style capture at a desert trophy truck show with race vehicles in the background, shot on a Hasselblad medium format camera.',
        imageSrc: '/assets/img/14.jpg',
      },
      {
        id: 'mj-15',
        title: 'Polaroid Chrome Ghost',
        caption:
          'Vintage polaroid image of a slinky cyborg with big antennas, candid upper-body editorial capture.',
        imageSrc: '/assets/img/15.jpg',
      },
      {
        id: 'mj-16',
        title: 'Obsidian Glass Whisper',
        caption:
          'Macro study of glossy black lips framed by fractured crystal shards and suspended droplets under stark glacial lighting.',
        imageSrc: '/assets/img/16.jpg',
      },
      {
        id: 'mj-17',
        title: 'Rust & Ember Grace',
        caption:
          'Editorial portrait in rust-stained linen amidst skeletal sun-bleached cars and drifting dust haze.',
        imageSrc: '/assets/img/17.jpg',
      },
    ],
  },
  {
    id: 'leathercraft',
    shortTitle: 'Leathercraft',
    title: 'Handmade Leathercraft Templates',
    summary:
      'Original cut patterns for handmade leather goods — including AirPod Pro cases on Cricut Design Space and an open Rodeo Wallet SVG pattern.',
    href: 'https://design.cricut.com/#/landing/profile/5a9782d6af0f733e26781e64',
    hrefLabel: 'Cricut Design Space',
    secondaryHref: 'https://fictiontribe.com/assets/rodeowalletpattern.svg',
    secondaryLabel: 'Rodeo Wallet SVG',
  },
  {
    id: 'dystopia-nft',
    shortTitle: 'Dystopia NFT',
    title: 'Dystopia — Generative Variant Editions',
    summary:
      'First experiment with generative, composite, and variant-layer art — 9 editions printed on canvas alongside on-chain OpenSea editions.',
    href: 'https://opensea.io/jamesrice',
    hrefLabel: 'OpenSea Gallery',
  },
  {
    id: 'facer',
    shortTitle: 'Facer',
    title: 'Facer — Smartwatch Dial Studies',
    summary:
      'Custom watch-face typography, minimal complications, and ambient kinetic dial experiments published on Facer.',
    href: 'https://www.facer.io/u/jamesrice',
    hrefLabel: 'Facer Watch Designs',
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
