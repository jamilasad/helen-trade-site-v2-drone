/*
  Customs guide content. DRAFT: every guide must be checked by Helen's practitioners and given a
  "last checked" date before launch. Rates and charges change with each budget and port tariff,
  so guides explain how things work and link to the official source for current figures.
*/

export interface GuideSection {
  heading: string;
  body?: string[];
  list?: string[];
  steps?: { t: string; d: string }[];
  table?: { head: string[]; rows: string[][] };
  links?: { label: string; href: string; note: string }[];
}

export interface Guide {
  slug: string;
  title: string;
  summary: string;
  group: 'Documents' | 'Process' | 'Costs' | 'Reference';
  sections: GuideSection[];
}

export const guides: Guide[] = [
  {
    slug: 'import-documents',
    title: 'Import document checklist',
    summary: 'By cargo type: what to send us, and who issues it.',
    group: 'Documents',
    sections: [
      {
        heading: 'Commercial goods under LC',
        table: {
          head: ['Document', 'Issued by', 'Why it is needed'],
          rows: [
            ['Commercial invoice', 'Supplier', 'Basis of the declared value'],
            ['Packing list', 'Supplier', 'Quantities and packages for examination'],
            ['Bill of lading or airway bill', 'Shipping line or airline', 'Title to the goods; needed for the delivery order'],
            ['LC copy and LCA form', 'Your bank', 'Proof the import is authorised and paid through a bank'],
            ['Import Registration Certificate (IRC)', 'Office of the Chief Controller of Imports and Exports', 'Registration as an importer'],
            ['Insurance cover note', 'Your insurer', 'Required for valuation and by the bank'],
            ['Certificate of origin', 'Supplier or chamber', 'Needed to claim a preferential rate'],
          ],
        },
      },
      {
        heading: 'Garment materials under bond',
        list: ['Commercial invoice and packing list', 'Bill of lading', 'Back-to-back LC copy', 'Valid bond licence', 'Utilization Declaration (UD) from your association'],
      },
      {
        heading: 'Machinery and capital goods',
        list: ['Commercial invoice and packing list', 'Bill of lading', 'LC copy', 'Approval letter if you claim a concessionary rate', 'Catalogue or technical specification for classification'],
      },
      {
        heading: 'Before you send',
        body: ['Check that the description, quantity and value match across the invoice, packing list, bill of lading and LC. Most delays we see start with a mismatch between these four documents.'],
      },
    ],
  },
  {
    slug: 'import-process',
    title: 'Import process, step by step',
    summary: 'From pre-arrival to delivery at your gate.',
    group: 'Process',
    sections: [
      {
        heading: 'The eight steps',
        steps: [
          { t: 'Pre-arrival', d: 'Documents collected and checked; permits applied for through the Bangladesh Single Window.' },
          { t: 'Manifest and arrival', d: 'The shipping line submits the manifest; the vessel berths and the container is discharged.' },
          { t: 'Bill of entry', d: 'Lodged in ASYCUDA World with the invoice, packing list and other documents attached.' },
          { t: 'Assessment', d: 'Customs checks classification and value and calculates duties and taxes.' },
          { t: 'Examination', d: 'If selected, the goods are physically examined in the presence of our staff.' },
          { t: 'Duty payment', d: 'Duties and taxes paid online through a-Chalan.' },
          { t: 'Release and delivery order', d: 'Customs issues the release order; the shipping line issues the delivery order.' },
          { t: 'Port dues, gate-out, delivery', d: 'Port charges settled, gate pass issued, container delivered and the empty returned.' },
        ],
      },
      {
        heading: 'How long it takes',
        body: [
          'It depends on the documents, the goods and whether the consignment is selected for examination. NBR’s Time Release Study 2022 reported an average of about 11 days from arrival to release at Chattogram. Our aim is to finish within the port’s free time.',
        ],
      },
    ],
  },
  {
    slug: 'export-process',
    title: 'Export process, step by step',
    summary: 'From booking to hand-over before cut-off.',
    group: 'Process',
    sections: [
      {
        heading: 'The five steps',
        steps: [
          { t: 'Booking', d: 'Space booked with the shipping line or airline; cut-off date confirmed.' },
          { t: 'Documents', d: 'Invoice, packing list, EXP, LC or contract and, for bonded garments, the UD.' },
          { t: 'Bill of export', d: 'Lodged in ASYCUDA World.' },
          { t: 'Examination and stuffing', d: 'Examination if selected; stuffing and sealing supervised.' },
          { t: 'Hand-over', d: 'Container handed to the line before cut-off; shipping documents returned to you.' },
        ],
      },
    ],
  },
  {
    slug: 'duties-and-taxes',
    title: 'Duties and taxes explained',
    summary: 'What each charge on your bill of entry means.',
    group: 'Costs',
    sections: [
      {
        heading: 'What you pay',
        table: {
          head: ['Code', 'Name', 'What it is'],
          rows: [
            ['CD', 'Customs duty', 'The basic import duty, set per HS code'],
            ['RD', 'Regulatory duty', 'An additional duty on some goods'],
            ['SD', 'Supplementary duty', 'Applies to selected goods, often luxury or protected items'],
            ['VAT', 'Value added tax', 'Charged at import and usually creditable for VAT-registered businesses'],
            ['AIT', 'Advance income tax', 'Adjustable against your income tax'],
            ['AT', 'Advance tax', 'Charged at import and adjustable under VAT rules'],
          ],
        },
      },
      {
        heading: 'How it is calculated',
        body: [
          'Duties are calculated on the assessable value, which starts from the CIF value of the goods. Each tax is applied in turn, so the total incidence can be much higher than the customs duty rate alone.',
          'Rates change with each national budget. For the current rate of any HS code, use the NBR Import Export Hub or ask us for an estimate.',
        ],
        links: [{ label: 'NBR Import Export Hub', href: 'https://hub.bangladeshcustoms.gov.bd/', note: 'Rates, documents and an approximate duty calculator by HS code' }],
      },
    ],
  },
  {
    slug: 'port-charges',
    title: 'Port free time and demurrage',
    summary: 'What starts the clock, what it costs, and how to stop it.',
    group: 'Costs',
    sections: [
      {
        heading: 'Three different charges',
        table: {
          head: ['Charge', 'Charged by', 'When it starts'],
          rows: [
            ['Storage rent', 'The port', 'After the port’s free days for a landed container'],
            ['Demurrage', 'The shipping line', 'When the container stays in the port beyond the line’s free days'],
            ['Detention', 'The shipping line', 'When the empty container is returned late'],
          ],
        },
      },
      {
        heading: 'How to avoid them',
        list: [
          'Send documents before the vessel arrives',
          'Arrange duty funds in advance from our estimate',
          'Negotiate free days with the shipping line when you book',
          'Book delivery with clearance so the truck is waiting at release',
        ],
      },
    ],
  },
  {
    slug: 'official-systems',
    title: 'Official systems and links',
    summary: 'The government systems behind every clearance.',
    group: 'Reference',
    sections: [
      {
        heading: 'Systems we use for you',
        links: [
          { label: 'ASYCUDA World', href: 'https://customs.gov.bd/', note: 'Customs declarations: bills of entry and export' },
          { label: 'Bangladesh Single Window', href: 'https://www.bswnbr.gov.bd/', note: 'Permits, licences and certificates from regulatory agencies' },
          { label: 'NBR Import Export Hub', href: 'https://hub.bangladeshcustoms.gov.bd/', note: 'Documents and duty rates by HS code, in English and Bangla' },
          { label: 'Bangladesh Customs', href: 'https://bangladeshcustoms.gov.bd/', note: 'Procedures, notices and the official duty calculator' },
        ],
      },
    ],
  },
  {
    slug: 'glossary',
    title: 'Glossary and Incoterms',
    summary: 'The abbreviations on your documents, in plain words.',
    group: 'Reference',
    sections: [
      {
        heading: 'Customs and shipping terms',
        table: {
          head: ['Term', 'Meaning'],
          rows: [
            ['B/L', 'Bill of lading: the shipping line’s receipt and title document'],
            ['AWB', 'Airway bill: the air equivalent of a bill of lading'],
            ['B/E', 'Bill of entry: the import declaration lodged with customs'],
            ['HS code', 'Harmonized System code that classifies goods and sets the duty rate'],
            ['IRC / ERC', 'Import and export registration certificates'],
            ['LC / LCA', 'Letter of credit and the LC authorisation form'],
            ['UD', 'Utilization Declaration for bonded garment materials'],
            ['EXP', 'Export permit form issued through your bank'],
            ['DO', 'Delivery order from the shipping line'],
            ['FCL / LCL', 'Full container load / less than container load'],
            ['TEU', 'Twenty-foot equivalent unit: one 20′ container'],
            ['ICD / ICT', 'Inland container depot / inland container terminal'],
          ],
        },
      },
      {
        heading: 'Common Incoterms',
        table: {
          head: ['Term', 'Seller delivers', 'You arrange'],
          rows: [
            ['EXW', 'At the seller’s premises', 'Everything from pick-up'],
            ['FOB', 'On board the vessel at origin', 'Sea freight, insurance, clearance, delivery'],
            ['CFR', 'On board, freight paid to destination', 'Insurance, clearance, delivery'],
            ['CIF', 'On board, freight and insurance paid', 'Clearance and delivery'],
            ['DAP', 'At your named place, not cleared', 'Clearance and duties'],
          ],
        },
      },
    ],
  },
  {
    slug: 'faq',
    title: 'Frequently asked questions',
    summary: 'Short answers to what importers ask us most.',
    group: 'Reference',
    sections: [
      { heading: 'When should I send documents?', body: ['As soon as your supplier ships. We can check them and plan classification before the vessel arrives.'] },
      { heading: 'Can you tell me the duty before I pay?', body: ['Yes. Send the invoice and product details and we give you an estimate by HS code.'] },
      { heading: 'Do you deliver to my factory?', body: ['Yes. Our trucks deliver from the port to factories and warehouses, and return the empty container.'] },
      { heading: 'Which stations do you work at?', body: ['Chattogram, Dhaka airport, ICD Kamalapur and Pangaon.'] },
      { heading: 'What if my goods are selected for examination?', body: ['Our staff attend the examination and answer customs’ questions on your behalf.'] },
      { heading: 'How do I get a quote?', body: ['Use the quote form or WhatsApp us a photo of your invoice.'] },
    ],
  },
];

export const guideGroups = ['Documents', 'Process', 'Costs', 'Reference'] as const;
