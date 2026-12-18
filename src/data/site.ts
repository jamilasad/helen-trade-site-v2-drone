/*
  All site content.
  `confirm: true` (or a "confirm" note) marks a fact Helen Trade must confirm or supply before launch.
  Draft customs content must be checked by Helen's practitioners before launch.
*/

export type ArtKind = 'import' | 'export' | 'transport' | 'air' | 'icd';

export const company = {
  name: 'Helen Trade International (Pvt.) Ltd.',
  short: 'Helen Trade',
  tagline: 'One of Bangladesh’s largest C&F agents',
  phoneDisplay: '+880 ·· ···· ····',
  phoneHref: '/contact/',
  whatsappHref: '/contact/',
  email: 'desk@ · · · ·',
  hours: 'Saturday to Thursday, 9:00–18:00',
  offices: [
    {
      city: 'Chattogram',
      role: 'Head office · Chattogram port and Custom House',
      address: 'Ghousia Bhaban (2nd Floor), 156 Sk. Mujib Road, Agrabad C/A, Chattogram',
    },
    {
      city: 'Dhaka',
      role: 'Dhaka airport, ICD Kamalapur and Pangaon',
      address: '98/1 (1st Floor), South Kamalapur, Dhaka-1217',
    },
  ],
};

export const nav = [
  { href: '/services/', label: 'Services' },
  { href: '/where-we-work/', label: 'Where we work' },
  { href: '/customs-guide/', label: 'Customs guide' },
  { href: '/about/', label: 'About' },
  { href: '/contact/', label: 'Contact' },
];

export const proof = [
  { value: '4', label: 'customs stations licensed', confirm: false },
  { value: '1986', label: 'first customs licence', confirm: true },
  { value: '2', label: 'offices: Chattogram and Dhaka', confirm: false },
  { value: 'Own', label: 'trucks to your door', confirm: true },
];

/* ---------------- Stations ---------------- */

export const stations = [
  {
    slug: 'chattogram',
    name: 'Chattogram Custom House',
    short: 'Chattogram',
    place: 'Chittagong Port',
    licence: '1770/86',
    since: '1986',
    office: 'Chattogram',
    art: 'import' as ArtKind,
    summary: 'Bangladesh’s main seaport and the busiest station we work at: full container loads, break bulk and project cargo.',
    handles: ['Import clearance (FCL and LCL)', 'Export clearance', 'Bonded and back-to-back LC cargo', 'Machinery and project cargo', 'Delivery by our trucks to your door'],
    notes: [
      'Port free time starts when your container is discharged, so we start on documents before the vessel berths.',
      'Since July 2026 the port handles delivery digitally, from delivery order to gate-out, linked to customs release.',
    ],
  },
  {
    slug: 'dhaka-airport',
    name: 'Dhaka Custom House',
    short: 'Dhaka airport',
    place: 'Hazrat Shahjalal International Airport',
    licence: '248/86',
    since: '1986',
    office: 'Dhaka',
    art: 'air' as ArtKind,
    summary: 'Air cargo clearance for urgent parts, samples, garment accessories and high-value goods.',
    handles: ['Air import clearance', 'Air export clearance', 'Samples and urgent spare parts', 'Delivery across Dhaka and Gazipur'],
    notes: ['Air cargo storage charges build quickly, so we aim to lodge the bill of entry on the day of arrival.'],
  },
  {
    slug: 'icd-kamalapur',
    name: 'ICD Kamalapur',
    short: 'ICD Kamalapur',
    place: 'Inland Container Depot, Dhaka',
    licence: '90/89',
    since: '1989',
    office: 'Dhaka',
    art: 'icd' as ArtKind,
    summary: 'Containers railed from Chattogram and cleared in Dhaka, close to your warehouse.',
    handles: ['Import clearance of rail-borne containers', 'Delivery within Dhaka', 'Empty container return'],
    notes: ['Rail capacity to Kamalapur varies; we advise when road delivery from Chattogram is faster.'],
  },
  {
    slug: 'pangaon',
    name: 'Pangaon Inland Container Terminal',
    short: 'Pangaon',
    place: 'Pangaon ICT, Keraniganj',
    licence: '424/14',
    since: '2014',
    office: 'Dhaka',
    art: 'icd' as ArtKind,
    summary: 'Containers barged up the river from Chattogram, cleared at the river terminal near Dhaka.',
    handles: ['Import clearance of barge-borne containers', 'Delivery to Dhaka and Narayanganj'],
    notes: ['River transit avoids the highway; we check barge schedules against your delivery date.'],
  },
];

/* ---------------- Services ---------------- */

export const services = [
  {
    slug: 'import-clearance',
    title: 'Import clearance',
    art: 'import' as ArtKind,
    short: 'Documents, HS classification, bill of entry, assessment, duty payment and release at every station we are licensed for.',
    lede: 'We take your shipment from arrival notice to release order: documents checked before the ship berths, goods classified correctly, duty paid on time, and nothing left waiting in the port.',
    includes: [
      'Pre-arrival check of invoice, packing list, bill of lading and LC papers',
      'HS classification and a duty estimate before you pay',
      'Permits and certificates through the Bangladesh Single Window',
      'Bill of entry lodged in ASYCUDA World',
      'Attendance at assessment and physical examination',
      'Duty payment by a-Chalan and release order',
      'Delivery order, port dues and gate pass',
    ],
    steps: [
      { t: 'Send us your documents', d: 'As soon as the supplier ships. We check them against the LC and flag problems while there is still time to fix them.' },
      { t: 'Classification and duty estimate', d: 'We classify each item by HS code and estimate duties and taxes so your funds are ready.' },
      { t: 'Bill of entry', d: 'Lodged in ASYCUDA World once the manifest is available.' },
      { t: 'Assessment and examination', d: 'Our staff attend customs assessment and any physical examination at the port.' },
      { t: 'Duty paid, goods released', d: 'Duty paid online by a-Chalan; customs issues the release order.' },
      { t: 'Delivered', d: 'Port dues settled, gate pass issued, and our truck brings the container to you.' },
    ],
    stations: ['chattogram', 'dhaka-airport', 'icd-kamalapur', 'pangaon'],
  },
  {
    slug: 'export-clearance',
    title: 'Export clearance',
    art: 'export' as ArtKind,
    short: 'Shipping bill, EXP and certificates of origin checked and lodged so your cargo makes its vessel cut-off.',
    lede: 'For garment factories and exporters who cannot miss a vessel: documents prepared and lodged early, examination attended, and cargo handed over before cut-off.',
    includes: [
      'Commercial invoice, packing list, EXP and contract or LC checked',
      'Utilization Declaration for bonded garment exports',
      'Bill of export lodged in ASYCUDA World',
      'Examination attendance and stuffing supervision',
      'Hand-over to the shipping line or airline before cut-off',
    ],
    steps: [
      { t: 'Booking and documents', d: 'Share the booking and draft documents; we check them against the LC and UD.' },
      { t: 'Bill of export', d: 'Lodged in ASYCUDA World with supporting documents.' },
      { t: 'Examination and stuffing', d: 'We attend any examination and supervise stuffing and sealing.' },
      { t: 'Hand-over', d: 'Cargo handed to the line or airline before cut-off; documents returned to you.' },
    ],
    stations: ['chattogram', 'dhaka-airport'],
  },
  {
    slug: 'transport',
    title: 'Transport and delivery',
    art: 'transport' as ArtKind,
    short: 'Our own trucks carry your container from the port to your factory or warehouse, and return the empty.',
    lede: 'Clearance and delivery by the same team, so there is no hand-over between a C&F agent and a transport contractor, and one person answers for your container until it reaches your gate.',
    includes: [
      'Prime mover and trailer for 20′ and 40′ containers',
      'Covered vans for loose cargo',
      'Delivery to factories, warehouses and EPZs across Bangladesh',
      'Delivery confirmation and empty container return',
    ],
    steps: [
      { t: 'Booked with clearance', d: 'Tell us the delivery address and receiving hours when you send documents.' },
      { t: 'Loaded at the gate', d: 'Our truck is waiting when the container is released.' },
      { t: 'On the road', d: 'We tell you when the truck leaves the port and when to expect it.' },
      { t: 'Delivered and returned', d: 'We confirm delivery and return the empty container to the depot.' },
    ],
    stations: ['chattogram', 'icd-kamalapur', 'pangaon'],
    confirm: true,
  },
  {
    slug: 'air-cargo',
    title: 'Air cargo clearance',
    art: 'air' as ArtKind,
    short: 'Clearance at Hazrat Shahjalal International Airport for urgent parts, samples and high-value goods.',
    lede: 'When a shipment is urgent enough to fly, the clearance has to be just as fast. Our Dhaka team works the airport every day.',
    includes: [
      'Air import and export clearance',
      'Samples, spare parts and garment accessories',
      'Same-day bill of entry where documents allow',
      'Delivery across Dhaka and Gazipur',
    ],
    steps: [
      { t: 'Airway bill and invoice', d: 'Send them before the flight lands.' },
      { t: 'Bill of entry', d: 'Lodged on arrival.' },
      { t: 'Release', d: 'Assessment, duty payment and release.' },
      { t: 'Delivery', d: 'Collected from the cargo village and delivered.' },
    ],
    stations: ['dhaka-airport'],
  },
  {
    slug: 'icd-and-river-terminal',
    title: 'ICD and river terminal clearance',
    art: 'icd' as ArtKind,
    short: 'Containers railed to ICD Kamalapur or barged to Pangaon, cleared close to Dhaka.',
    lede: 'For Dhaka-bound cargo, clearing inland can be cheaper and calmer than the highway. We clear at both inland stations and advise which route suits each shipment.',
    includes: [
      'Clearance at ICD Kamalapur (rail)',
      'Clearance at Pangaon ICT (river)',
      'Advice on rail, river or road for each shipment',
      'Delivery within Dhaka and Narayanganj',
    ],
    steps: [
      { t: 'Route choice', d: 'We compare rail, river and road for cost and time.' },
      { t: 'Transit', d: 'The container moves inland under customs control.' },
      { t: 'Clearance inland', d: 'Bill of entry, assessment and release at the inland station.' },
      { t: 'Delivery', d: 'Short final leg to your door.' },
    ],
    stations: ['icd-kamalapur', 'pangaon'],
  },
];

/* ---------------- Journey ---------------- */

export const stages = [
  {
    id: 'stage-1',
    label: 'Before berthing',
    title: 'We start before the ship arrives.',
    text: 'We collect and check your invoice, packing list, bill of lading and LC papers, classify the goods by HS code and arrange any permits through the Bangladesh Single Window, so nothing waits on paper when the vessel berths.',
    short: 'We check your invoice, B/L and LC papers and file any permits before the vessel berths.',
    chips: ['Commercial invoice', 'Packing list', 'Bill of lading', 'LC copy', 'IRC'],
    link: { href: '/customs-guide/import-documents/', text: 'Import document checklist' },
  },
  {
    id: 'stage-2',
    label: 'At the port',
    title: 'Landed, and the free-time clock starts.',
    text: 'Once your container is discharged, port free time begins. We track it from the first hour so storage rent and shipping-line demurrage don’t eat your margin.',
    short: 'Free time starts at discharge. We track it from the first hour to keep rent and demurrage off your bill.',
    chips: ['Port free time', 'Storage rent', 'Demurrage'],
    link: { href: '/customs-guide/port-charges/', text: 'How port charges work' },
  },
  {
    id: 'stage-3',
    label: 'Customs',
    title: 'Bill of entry to release order.',
    text: 'We lodge the bill of entry in ASYCUDA World, attend assessment and physical examination, pay duty by a-Chalan and obtain the release order.',
    short: 'We lodge the bill of entry, attend the examination, pay the duty and get the release order.',
    chips: ['Bill of entry', 'Assessment', 'Examination', 'Duty payment', 'Release'],
    link: { href: '/customs-guide/import-process/', text: 'Import process, step by step' },
  },
  {
    id: 'stage-4',
    label: 'Port gate',
    title: 'Delivery order, port dues, gate pass.',
    text: 'We secure the delivery order, settle port dues and clear the gate through the port’s digital delivery system, with our own truck already loaded.',
    short: 'We get the delivery order, settle port dues and clear the gate, our truck already loaded.',
    chips: ['Delivery order', 'Port dues', 'Gate pass'],
    link: { href: '/services/transport/', text: 'Our transport service' },
  },
  {
    id: 'stage-5',
    label: 'Your gate',
    title: 'Delivered by the team that cleared it.',
    text: 'Our vehicles carry your container to your factory or warehouse. We confirm delivery and return the empty. One team and one contact, from ship to gate.',
    short: 'Our trucks deliver to your factory and return the empty. One team, ship to gate.',
    chips: ['Prime mover and trailer', 'Covered van', 'Delivery confirmation'],
    link: { href: '/contact/', text: 'Get a quote' },
  },
];

/* ---------------- Clients ---------------- */

/* Demo only (round 10): real clients from Helen's NBR lists, logos taken from each company's own website
   (sources in art-review/client-logos.md). Every one still needs the company's permission before launch.
   ink: how the logo sits on the navy band. light/dark = transparent logo with light or dark artwork (shown white
   until hover, then in colour, on paper for dark ones); plate = has its own white box; keep = own coloured box. */
export const clients = [
  { name: 'Global Brand', logo: 'global-brand.svg', ink: 'light' },
  { name: 'X Ceramics Group', logo: 'x-ceramics.webp', ink: 'dark' },
  { name: 'BHL Ceramic', logo: 'bhl-ceramic.svg', ink: 'light' },
  { name: 'Excel Technologies', logo: 'excel.png', ink: 'light' },
  { name: 'ACI Motors', logo: 'aci-motors.svg', ink: 'dark' },
  { name: 'HATIL', logo: 'hatil.svg', ink: 'keep' },
  { name: 'JACK', logo: 'jack.png', ink: 'light' },
  { name: 'Golden Harvest', logo: 'golden-harvest.png', ink: 'dark' },
  { name: 'Netcom Trade International', logo: 'nti.png', ink: 'plate' },
  { name: 'X Monalisa', logo: 'monalisa.webp', ink: 'dark' },
  { name: 'Fu-Wang Ceramic', logo: 'fu-wang.webp', ink: 'dark' },
  { name: 'Grameen Distribution', logo: 'grameen-distribution.svg', ink: 'light' },
  { name: 'Quality Feeds', logo: 'quality-feeds.png', ink: 'dark' },
  { name: 'Ceramic Gallery', logo: 'ceramic-gallery.webp', ink: 'light' },
  { name: 'Index Agro', logo: 'index-agro.webp', ink: 'dark' },
] as const;
export const clientsMore = { n: '440', label: 'more importers cleared this year' };
/* More of the busiest importers (the same NBR lists), on one box each out in the yard's other blocks, seen from the air
   (the partners' overview on the home page). A logo where the company publishes one (Star Tech: its own site,
   stel.com.bd); otherwise its name in stencil capitals. Demo only: needs each company's permission. Never their counts. */
export const clientsBig: { name: string; logo?: string; ink?: 'dark' | 'light' }[] = [
  { name: 'IFS Texwear' }, { name: 'Magpie Composite Textile' }, { name: 'Boishakhi Fashion' },
  { name: 'CY Moulding' }, { name: 'Star Tech & Engineering', logo: 'star-tech.svg', ink: 'dark' }, { name: 'Quality Hospitality' },
];

export const memberships = [
  { name: 'Chattogram Customs Agents Association', note: 'Member' },
  { name: 'Dhaka Customs Agents Association', note: 'Member' },
];

/* ---------------- Finder (draft checklists) ---------------- */

export const finder = {
  import: {
    commercial: ['Commercial invoice', 'Packing list', 'Bill of lading or airway bill', 'LC copy and LCA form', 'Import Registration Certificate (IRC)', 'Insurance cover note', 'Certificate of origin'],
    rmg: ['Commercial invoice', 'Packing list', 'Bill of lading', 'Back-to-back LC copy', 'Bond licence', 'Utilization Declaration (UD)'],
    machinery: ['Commercial invoice', 'Packing list', 'Bill of lading', 'LC copy', 'Project or BIDA approval if claiming concession', 'Catalogue or technical specification'],
  },
  export: {
    commercial: ['Commercial invoice', 'Packing list', 'EXP form', 'Sales contract or export LC', 'Certificate of origin'],
    rmg: ['Commercial invoice', 'Packing list', 'EXP form', 'Export LC or contract', 'Utilization Declaration (UD)', 'GSP certificate of origin'],
    machinery: ['Commercial invoice', 'Packing list', 'EXP form', 'Sales contract', 'Re-export permission if applicable'],
  },
} as const;

/* ---------------- Cargo categories (round 10) ----------------
   Fahim's seven categories (with his sub-items first) plus the ones Helen's own 2025–26 NBR import list shows
   in volume. Examples come from that list; no client, value or volume is published. `docs` are DRAFT extras on
   top of the standard import papers: Helen must confirm every line. `tint` recolours the one container photo. */
export const categories = [
  { id: 'machinery', name: 'Machinery & spare parts', hs: '84', tint: 'hue-rotate(178deg) saturate(.75) brightness(.92)',
    blurb: 'Factory lines, capital machinery and the parts that keep them running, with the approvals that unlock concessionary duty.',
    products: ['Air compressors', 'Embroidery and sewing machines', 'Pumps and motors', 'Moulds and dies', 'Capital machinery for new lines', 'Machine spare parts'],
    docs: ['BIDA or project approval', 'Technical catalogue', 'LC copy'] },
  { id: 'ceramic', name: 'Ceramic industry', hs: '25 · 32 · 69', tint: 'none', fahim: true,
    blurb: 'Raw materials for tile and sanitaryware plants, by the shipload, and the finished products too.',
    products: ['Ceramic raw materials', 'Ball clay, china clay, feldspar', 'Glazes, frits and pigments', 'Industrial ceramic materials', 'Ceramic products: tiles and sanitaryware', 'Kiln and line spares'],
    docs: ['Certificate of analysis', 'Lab test where asked'] },
  { id: 'electrical', name: 'Electrical & electronics', hs: '85', tint: 'hue-rotate(200deg) saturate(.9) brightness(.7)',
    blurb: 'Power, IT and electrical goods for distributors and factories.',
    products: ['Electric motors and generators', 'UPS and power supplies', 'Computers and IT hardware', 'Cables and switchgear', 'CCTV and networking'],
    docs: ['BTRC clearance for radio equipment', 'BSTI where listed'] },
  { id: 'chemicals', name: 'Chemicals', hs: '28 · 29 · 38', tint: 'hue-rotate(95deg) saturate(.7) brightness(.75)', fahim: true,
    blurb: 'Industrial chemicals and raw materials, handled with the paperwork each one needs.',
    products: ['All types of industrial chemicals', 'Chemical raw materials', 'Solvents: toluene, acetone, methanol', 'Soda ash, silica gel, sodium sulphate', 'Paints, adhesives and binders', 'Other chemical products'],
    docs: ['MSDS', 'Licence for controlled chemicals'] },
  { id: 'textiles', name: 'Textiles & fabrics', hs: '50 – 60', tint: 'hue-rotate(305deg) saturate(.8) brightness(.62)', fahim: true,
    blurb: 'Fabric, yarn and trims for garment and home-textile makers, under bond or duty-paid.',
    products: ['All types of fabrics', 'Woven fabrics', 'Knitted fabrics', 'Yarn and thread', 'Nonwovens and PU leather', 'Other textile materials'],
    docs: ['Bond licence', 'Utilization Declaration (UD)', 'Back-to-back LC'] },
  { id: 'food', name: 'Food & beverage', hs: '04 – 22', tint: 'hue-rotate(-28deg) saturate(1.1) brightness(.82)', fahim: true,
    blurb: 'Packaged food and drink for importers and brands, cleared with the tests food needs.',
    products: ['Chocolates', 'Beverages', 'Milk tea ingredients', 'Milk powder and UHT milk', 'Jams, cereals, tea and coffee', 'Other food products'],
    docs: ['BSTI certificate where listed', 'Radioactivity test', 'Health certificate'] },
  { id: 'feed', name: 'Animal feed & agro', hs: '10 · 23', tint: 'hue-rotate(60deg) saturate(.6) brightness(.8)',
    blurb: 'Bulk feed ingredients and grain for poultry, fish and cattle feed mills.',
    products: ['Fish meal', 'Poultry meal', 'Corn gluten meal', 'Maize in bulk', 'Feed additives'],
    docs: ['Import permit (Livestock)', 'Radioactivity test', 'Health certificate'] },
  { id: 'wood', name: 'Wooden products & boards', hs: '44 · 94', tint: 'hue-rotate(-18deg) saturate(.75) brightness(.55)', fahim: true,
    blurb: 'Boards and timber products for furniture makers, builders and fit-out.',
    products: ['MDF boards', 'Plywood', 'Hardboard', 'Veneer boards', 'Doors and furniture', 'Other wooden products'],
    docs: ['Phytosanitary certificate', 'Fumigation certificate'] },
  { id: 'paper', name: 'Paper, pulp & packaging', hs: '47 · 48', tint: 'saturate(0) brightness(1.05)',
    blurb: 'Pulp for mills and board and film for packaging and print.',
    products: ['Kraft and fluff pulp', 'Paperboard', 'Coated and copy paper', 'Corrugated paper', 'Packaging film'],
    docs: ['Commercial invoice with GSM', 'Certificate of origin'] },
  { id: 'plastics', name: 'Plastics & rubber', hs: '39 · 40', tint: 'hue-rotate(160deg) saturate(.9) brightness(.85)',
    blurb: 'Sheet, pipe, film and rubber for manufacturers and traders.',
    products: ['PET and PVC sheet', 'Pipes and fittings', 'Tapes and stickers', 'Tyres', 'TPR and rubber compounds'],
    docs: ['Certificate of origin'] },
  { id: 'metals', name: 'Metals & hardware', hs: '72 – 83', tint: 'saturate(0) brightness(.55)',
    blurb: 'Steel, aluminium, copper and the hardware made from them.',
    products: ['Steel sheet, bar and wire', 'Aluminium profile and plate', 'Copper tube', 'Screws, fasteners and springs', 'Tools and blades'],
    docs: ['Mill test certificate', 'Certificate of origin'] },
  { id: 'glass', name: 'Glass industry', hs: '70', tint: 'hue-rotate(150deg) saturate(.45) brightness(1)', fahim: true,
    blurb: 'Raw materials for glass makers and finished glass for building and homes.',
    products: ['Glass raw materials', 'Glassware', 'Mirror and plate glass', 'Glass fibre cloth', 'Other glass products'],
    docs: ['Certificate of analysis'] },
  { id: 'bags', name: 'Bags & similar articles', hs: '42 · 63', tint: 'hue-rotate(320deg) saturate(1) brightness(.75)', fahim: true,
    blurb: 'Finished bags and the materials bag makers bring in.',
    products: ['All types of bags', 'Travel bags', 'Shopping bags', 'Backpacks and trolley bags', 'Other similar articles'],
    docs: ['Certificate of origin'] },
  { id: 'medical', name: 'Medical & instruments', hs: '30 · 90', tint: 'hue-rotate(185deg) saturate(.25) brightness(1.15)',
    blurb: 'Medical devices, consumables and instruments for hospitals and distributors.',
    products: ['Medical devices', 'X-ray film and imaging', 'Surgical consumables', 'Gauges and lab instruments'],
    docs: ['DGDA approval', 'Certificate of origin'] },
  { id: 'vehicles', name: 'Vehicles & parts', hs: '87', tint: 'hue-rotate(-40deg) saturate(1.2) brightness(.6)',
    blurb: 'Tractors, three-wheelers and parts for dealers and assemblers.',
    products: ['Tractors and farm machines', 'Electric three-wheelers', 'Auto and three-wheeler parts', 'Tyres and batteries'],
    docs: ['BRTA documents where needed', 'Certificate of origin'] },
  { id: 'fitout', name: 'Hotel & project fit-out', hs: '94 · 69 · 63', tint: 'hue-rotate(25deg) saturate(.35) brightness(.9)',
    blurb: 'Everything a new hotel or office needs, cleared as one project.',
    products: ['Hotel furniture', 'Bathroom fittings', 'Linen and towels', 'Kitchen and laundry equipment'],
    docs: ['Project approval if claiming concession', 'Packing list per room'] },
] as const;
