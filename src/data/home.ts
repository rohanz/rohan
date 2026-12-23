// The classic home page's sections, copy and project order (src/pages/index.astro).
// Sections and projects are ordered to lead with the strongest work; awards
// come from each project's frontmatter.
// Copy rule: no line repeats the one before it. A statement listing what is
// built, then one sentence per project led by its strongest fact. (No category
// label: the statement says it.) Blurbs are cut down from each project's
// `summary`, nothing added.
// Two projects a section: the page is a selection, the rest are on /projects.
// Every row must be a listed project: the page refuses to build otherwise, and
// home.test.ts checks the same against the content files.
//
// Import-free by contract, like the other files in this folder.

export type HomeSectionId = 'agents' | 'products' | 'systems' | 'audio';
export interface HomeRow { slug: string; text: string }
export interface HomeSection { id: HomeSectionId; field: 'purple' | 'ink' | 'paper'; statement: string; rows: HomeRow[] }

export const HOME_SECTIONS: HomeSection[] = [
  {
    id: 'agents',
    field: 'purple',
    statement: 'agents, fine-tuned models and tooling',
    rows: [
      { slug: 'room', text: "coding agents on one repository see each other's uncommitted edits and preview the merged result before anyone commits." },
      { slug: 'quantlab-analyst', text: 'small open models fine-tuned on one rtx 4090 into a financial memo system where every number is mechanically verified.' },
    ],
  },
  {
    id: 'products',
    field: 'ink',
    statement: 'full-stack products',
    rows: [
      { slug: 'careersphere', text: 'maps your skills to realistic next roles, skill gaps, live courses and matching jobs, on official skillsfuture data.' },
      { slug: 'patentease', text: "a mobile app for filing patents that checks each filing against existing patents from singapore's ipos database and shows the closest ones." },
    ],
  },
  {
    id: 'systems',
    field: 'paper',
    statement: 'systems engineering and data pipelines',
    rows: [
      { slug: 'clickstream-engine', text: 'a rust program that turns 60 million messy log events from an online shop into clean tables of visits and sales, in about two seconds.' },
      { slug: 'quantlab-systems', text: 'a deterministic c++ limit order book at 10m ops/sec, behind a risk gateway no strategy can bypass.' },
    ],
  },
  {
    id: 'audio',
    field: 'purple',
    statement: 'dsp, plugins and music software',
    rows: [
      { slug: 'bqst', text: 'a mastering plugin in c++/juce with custom dsp, saturation, oversampling and a hardware-inspired interface.' },
      { slug: 'soundfeel', text: 'an open-source library of interface sounds for the web, each calculated in the browser at the moment it plays.' },
    ],
  },
];
