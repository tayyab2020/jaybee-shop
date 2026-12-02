// Product catalogue transcribed from the 2026 supplier catalogue.
// `cost` values are the supplier's trade prices in GBP, excluding VAT.
// Selling prices are placeholders (see seed.js) and are meant to be set in the admin panel.

const MATTRESS_SIZES = [
  ['Single', '90 × 190 cm'],
  ['Small Double (4ft)', '120 × 190 cm'],
  ['Double', '135 × 190 cm'],
  ['King', '150 × 200 cm'],
  ['Super King', '180 × 200 cm'],
];
const DUVET_SIZES = [
  ['Single', '135 × 200 cm'],
  ['Double', '200 × 200 cm'],
  ['King', '230 × 220 cm'],
  ['Super King', '260 × 220 cm'],
];
const FLAT_SHEET_SIZES = [
  ['Single', '180 × 254 cm'],
  ['Double', '240 × 254 cm'],
  ['King', '260 × 254 cm'],
  ['Super King', '280 × 254 cm'],
];

const MICROFIBRE_FITTED_COLOURS = ['White', 'Cream', 'Silver', 'Grey', 'Charcoal', 'Black', 'Navy', 'Sky', 'Pink', 'Burgundy', 'Brown'];

const categories = [
  { slug: 'sheets', name: 'Sheets', description: 'Fitted and flat sheets in cotton and soft brushed microfibre, in every UK bed size.', sort: 1 },
  { slug: 'fitted-sheets', parent: 'sheets', name: 'Fitted Sheets', description: 'Deep-pocket fitted sheets with all-round elastic that stay put, from 26cm to 40cm deep.', sort: 1 },
  { slug: 'flat-sheets', parent: 'sheets', name: 'Flat Sheets', description: 'Generous flat sheets in crisp T200 cotton or soft brushed microfibre.', sort: 2 },
  { slug: 'duvet-covers', name: 'Duvet Covers', description: 'Duvet cover sets with matching pillowcases, in plain colours and classic stripes.', sort: 2 },
  { slug: 'duvets', name: 'Duvets', description: 'Hollowfibre-filled duvets from a light 4.5 tog to a cosy 15 tog.', sort: 3 },
  { slug: 'mattress-care', name: 'Mattress Care', description: 'Toppers for extra comfort and protectors that keep your mattress fresh for longer.', sort: 4 },
  { slug: 'mattress-toppers', parent: 'mattress-care', name: 'Mattress Toppers', description: 'Thick 10cm microfibre toppers that add a soft, supportive layer to any mattress.', sort: 1 },
  { slug: 'mattress-protectors', parent: 'mattress-care', name: 'Mattress Protectors', description: 'Quilted, terry and fully zipped protectors, waterproof and non-waterproof.', sort: 2 },
  { slug: 'pillow-protectors', name: 'Pillow Protectors', description: 'Quilted pillow protectors in packs of four, with zip closures.', sort: 5 },
  { slug: 'throws-blankets', name: 'Throws & Blankets', description: 'Chunky ribbed throws for the bed or the sofa.', sort: 6 },
  { slug: 'home-pet', name: 'Home & Pet', description: 'Cushion covers, seat pads and cosy beds for your dog.', sort: 7 },
  { slug: 'cushions-seat-pads', parent: 'home-pet', name: 'Cushions & Seat Pads', description: 'Easy-care cushion covers and velvet seat pads.', sort: 1 },
  { slug: 'pet-beds', parent: 'home-pet', name: 'Pet Beds', description: 'Soft, washable beds for dogs and cats.', sort: 2 },
];

/**
 * Builds variants from option lists. `price(values)` returns the trade cost in GBP
 * for a combination, or null if that combination isn't sold.
 */
function matrix(optionValues, price) {
  const combos = optionValues.reduce((acc, values) => acc.flatMap((c) => values.map((v) => [...c, v])), [[]]);
  return combos
    .map((values) => ({ values, cost: price(values) }))
    .filter((v) => v.cost != null);
}

const bySize = (table) => (values) => table[values[0]] ?? null;

const products = [
  {
    slug: 'microfibre-mattress-topper-10cm',
    category: 'mattress-toppers',
    name: '10cm Microfibre Mattress Topper',
    subtitle: 'Extra comfort, extra support, better sleep',
    kind: 'topper',
    featured: true,
    description:
      'Give a tired mattress a new lease of life. This 4 inch (10cm) deep topper is filled to 1000 GSM and covered in soft brushed microfibre, so it adds a thick, cushioned layer that still feels supportive. Elasticated corner straps hold it in place on the mattress.',
    features: ['Soft brushed microfibre', '1000 GSM filling', '4 inch / 10cm deep', 'Fade resistant', 'Machine washable'],
    included: '1 × microfibre mattress topper',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C on a gentle cycle. Tumble dry on low and shake out to redistribute the filling.',
    options: ['Size', 'Colour'],
    variants: matrix([MATTRESS_SIZES.map((s) => s[0]), ['White', 'Grey']], ([size, colour]) => ({
      White: { Single: 9.4, 'Small Double (4ft)': 10.9, Double: 11.35, King: 12.0, 'Super King': 13.15 },
      Grey: { Single: 9.5, 'Small Double (4ft)': 11.0, Double: 11.5, King: 12.2, 'Super King': 13.3 },
    }[colour][size])),
  },
  {
    slug: 'cotton-fitted-sheet-30cm',
    category: 'fitted-sheets',
    name: '30cm Deep Cotton Fitted Sheet',
    subtitle: 'T200 thread count, 30cm deep pocket',
    kind: 'fitted',
    featured: true,
    description:
      'A breathable T200 cotton-feel fitted sheet with a 30cm deep pocket and elastic all the way round, so it fits standard and deeper mattresses without riding up. Hotel quality at an everyday price. Matching pillowcases are available in packs of four.',
    features: ['100% cotton feel', 'T200 thread count', '30cm deep pocket', 'Breathable', 'Fade resistant', 'Easy care'],
    included: '1 × T200 cotton fitted sheet (or 4 × pillowcases if selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low. Warm iron if needed.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillowcases (pack of 4)'], ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy', 'Sky', 'Red']],
      bySize({ Single: 3.79, 'Small Double (4ft)': 4.22, Double: 4.53, King: 5.06, 'Super King': 5.39, 'Pillowcases (pack of 4)': 2.08 })
    ),
  },
  {
    slug: 'cotton-fitted-sheet-40cm',
    category: 'fitted-sheets',
    name: '40cm Extra Deep Cotton Fitted Sheet',
    subtitle: 'T200 thread count, 40cm extra deep pocket',
    kind: 'fitted',
    description:
      'Made for deep mattresses and mattress-plus-topper combinations. The 40cm pocket and all-round elastic give a snug, smooth fit, and the T200 cotton-feel fabric stays cool and breathable through the night.',
    features: ['100% cotton feel', 'T200 thread count', '40cm extra deep pocket', 'Breathable', 'Fade resistant', 'Easy care'],
    included: '1 × T200 cotton fitted sheet (or 4 × pillowcases if selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low. Warm iron if needed.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillowcases (pack of 4)'], ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy']],
      bySize({ Single: 4.33, 'Small Double (4ft)': 5.02, Double: 5.39, King: 5.82, 'Super King': 6.15, 'Pillowcases (pack of 4)': 2.08 })
    ),
  },
  {
    slug: 'microfibre-fitted-sheet-26cm',
    category: 'fitted-sheets',
    name: '26cm Microfibre Fitted Sheet',
    subtitle: 'Soft brushed microfibre, 26cm pocket',
    kind: 'fitted',
    featured: true,
    description:
      'Our softest everyday fitted sheet. Brushed microfibre feels warm and smooth from the first night, washes easily and dries quickly, and it comes in eleven colours to match any bedroom.',
    features: ['Soft brushed microfibre', '26cm pocket', 'Fade resistant', 'Easy care', 'Machine washable'],
    included: '1 × microfibre fitted sheet (or 4 × pillowcases if selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low. Little or no ironing needed.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillowcases (pack of 4)'], MICROFIBRE_FITTED_COLOURS],
      bySize({ Single: 1.58, 'Small Double (4ft)': 1.8, Double: 2.02, King: 2.16, 'Super King': 2.3, 'Pillowcases (pack of 4)': 1.44 })
    ),
  },
  {
    slug: 'microfibre-fitted-sheet-40cm',
    category: 'fitted-sheets',
    name: '40cm Extra Deep Microfibre Fitted Sheet',
    subtitle: 'Soft brushed microfibre, 40cm extra deep pocket',
    kind: 'fitted',
    description:
      'All the softness of brushed microfibre with an extra deep 40cm pocket for thicker mattresses. Easy to wash, quick to dry and available in eleven colours.',
    features: ['Soft brushed microfibre', '40cm extra deep pocket', 'Fade resistant', 'Easy care', 'Machine washable'],
    included: '1 × microfibre fitted sheet (or 4 × pillowcases if selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low. Little or no ironing needed.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillowcases (pack of 4)'], MICROFIBRE_FITTED_COLOURS],
      bySize({ Single: 1.8, 'Small Double (4ft)': 2.09, Double: 2.23, King: 2.38, 'Super King': 2.52, 'Pillowcases (pack of 4)': 1.44 })
    ),
  },
  {
    slug: 'cotton-flat-sheet',
    category: 'flat-sheets',
    name: 'Cotton Flat Sheet',
    subtitle: 'T200 thread count, crisp cotton finish',
    kind: 'flat',
    description:
      'A generously sized flat sheet in crisp T200 cotton-feel fabric. Use it as a top sheet under your duvet or tuck it over the mattress the traditional way.',
    features: ['100% cotton feel', 'T200 thread count', 'Breathable', 'Fade resistant', 'Easy care'],
    included: '1 × T200 cotton flat sheet',
    guide: FLAT_SHEET_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low. Warm iron if needed.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [FLAT_SHEET_SIZES.map((s) => s[0]), ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy']],
      bySize({ Single: 4.15, Double: 5.42, King: 5.84, 'Super King': 6.13 })
    ),
  },
  {
    slug: 'microfibre-flat-sheet',
    category: 'flat-sheets',
    name: 'Microfibre Flat Sheet',
    subtitle: 'Soft brushed microfibre, everyday comfort',
    kind: 'flat',
    description:
      'A soft, lightweight flat sheet in brushed microfibre. It washes and dries quickly and needs little or no ironing.',
    features: ['Soft brushed microfibre', 'Fade resistant', 'Easy care', 'Machine washable'],
    included: '1 × microfibre flat sheet',
    guide: FLAT_SHEET_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [FLAT_SHEET_SIZES.map((s) => s[0]), ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy']],
      bySize({ Single: 1.87, Double: 2.3, King: 2.59, 'Super King': 2.81 })
    ),
  },
  {
    slug: 'cotton-duvet-cover-set',
    category: 'duvet-covers',
    name: 'Cotton Duvet Cover Set',
    subtitle: 'T200 thread count, with pillowcases',
    kind: 'duvetcover',
    featured: true,
    description:
      'A classic plain duvet cover in breathable T200 cotton-feel fabric, finished with a popper button closure. Each set comes with two matching pillowcases.',
    features: ['100% cotton feel', 'T200 thread count', 'Breathable', 'Popper button closure', 'Fade resistant'],
    included: '1 × T200 cotton duvet cover + 2 × pillowcases',
    guide: DUVET_SIZES,
    care: 'Machine wash at 40°C. Fasten the poppers before washing. Tumble dry on low.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [DUVET_SIZES.map((s) => s[0]), ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy']],
      bySize({ Single: 6.46, Double: 9.14, King: 10.9, 'Super King': 11.14 })
    ),
  },
  {
    slug: 'plain-microfibre-duvet-cover-set',
    category: 'duvet-covers',
    name: 'Plain Microfibre Duvet Cover Set',
    subtitle: 'Soft brushed microfibre, timeless plain design',
    kind: 'duvetcover',
    description:
      'Soft brushed microfibre in nine plain colours. Warm, smooth and easy to look after, with a popper button closure and two matching pillowcases in every set.',
    features: ['Soft brushed microfibre', 'Popper button closure', 'Fade resistant', 'Easy care', 'Machine washable'],
    included: '1 × microfibre duvet cover + 2 × pillowcases',
    guide: DUVET_SIZES,
    care: 'Machine wash at 40°C. Fasten the poppers before washing. Tumble dry on low.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [DUVET_SIZES.map((s) => s[0]), ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy', 'Sky', 'Pink', 'Burgundy']],
      bySize({ Single: 2.92, Double: 3.83, King: 4.54, 'Super King': 5.13 })
    ),
  },
  {
    slug: 'stripe-duvet-cover-set',
    category: 'duvet-covers',
    name: 'Stripe Duvet Cover Set',
    subtitle: 'Soft brushed microfibre, classic stripe design',
    kind: 'stripe',
    description:
      'A tone-on-tone satin stripe on soft brushed microfibre gives this set a smart, hotel-style look. Popper button closure, with two matching pillowcases.',
    features: ['Soft brushed microfibre', 'Classic stripe design', 'Popper button closure', 'Fade resistant', 'Machine washable'],
    included: '1 × stripe duvet cover + 2 × pillowcases',
    guide: DUVET_SIZES,
    care: 'Machine wash at 40°C. Fasten the poppers before washing. Tumble dry on low.',
    options: ['Size', 'Colour'],
    variants: matrix(
      [DUVET_SIZES.map((s) => s[0]), ['White', 'Cream', 'Silver', 'Grey', 'Black', 'Navy', 'Sky', 'Pink', 'Burgundy', 'Brown']],
      bySize({ Single: 3.1, Double: 3.96, King: 4.61, 'Super King': 5.26 })
    ),
  },
  {
    slug: 'waterproof-quilted-mattress-protector',
    category: 'mattress-protectors',
    name: 'Waterproof Quilted Mattress Protector',
    subtitle: 'Comfort, protection and peace of mind',
    kind: 'protector',
    featured: true,
    description:
      'A soft quilted top with a waterproof barrier underneath protects your mattress from spills, sweat and accidents without crinkling. Elastic all the way round keeps it firmly in place. Also available for Moses baskets.',
    features: ['Waterproof protection', 'Quilted microfibre top', 'Breathable', 'Hypoallergenic', '360° elastic', 'Machine washable'],
    included: '1 × waterproof quilted mattress protector (or the pack selected)',
    guide: [...MATTRESS_SIZES, ['Moses Basket', 'Fits standard Moses basket mattresses']],
    care: 'Machine wash at 40°C. Tumble dry on low. Do not iron.',
    options: ['Size'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Moses Basket', 'Pillow Protectors (pack of 4)']],
      bySize({ Single: 2.8, 'Small Double (4ft)': 3.55, Double: 3.9, King: 4.3, 'Super King': 4.9, 'Moses Basket': 1.19, 'Pillow Protectors (pack of 4)': 4.0 })
    ),
  },
  {
    slug: 'quilted-mattress-protector',
    category: 'mattress-protectors',
    name: 'Quilted Mattress Protector (Non-Waterproof)',
    subtitle: 'Comfort, softness and everyday protection',
    kind: 'protector',
    description:
      'A soft, breathable quilted layer that keeps your mattress clean and adds a little extra comfort. Ideal if you don’t need a waterproof barrier.',
    features: ['Soft brushed microfibre', 'Quilted top', 'Breathable', 'Hypoallergenic', '360° elastic', 'Machine washable'],
    included: '1 × quilted mattress protector (or the pack selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C. Tumble dry on low.',
    options: ['Size'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillow Protectors (pack of 4)']],
      bySize({ Single: 2.5, 'Small Double (4ft)': 2.8, Double: 3.1, King: 3.6, 'Super King': 3.9, 'Pillow Protectors (pack of 4)': 2.8 })
    ),
  },
  {
    slug: 'waterproof-mattress-encasement',
    category: 'mattress-protectors',
    name: 'Waterproof Zipped Mattress Encasement',
    subtitle: 'Full mattress protection, zip encasement',
    kind: 'encasement',
    description:
      'Covers the whole mattress and zips closed for complete protection on every side. The polycotton cover has a waterproof barrier and fits mattresses up to 30cm deep.',
    features: ['Polycotton, 30cm deep', 'Fully zip encased', 'Waterproof barrier', 'Hypoallergenic', 'Machine washable'],
    included: '1 × waterproof mattress encasement',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 40°C with the zip closed. Line dry or tumble dry on low.',
    options: ['Size'],
    variants: matrix([MATTRESS_SIZES.map((s) => s[0])], bySize({ Single: 3.9, 'Small Double (4ft)': 4.7, Double: 5.06, King: 5.3, 'Super King': 6.1 })),
  },
  {
    slug: 'terry-towelling-mattress-protector',
    category: 'mattress-protectors',
    name: 'Terry Towelling Waterproof Mattress Protector',
    subtitle: 'T200 terry cotton top, 30cm deep',
    kind: 'terry',
    description:
      'An absorbent terry towelling surface over a waterproof backing, fitted with a 30cm deep elasticated skirt. Quiet, comfortable and a favourite for children’s beds.',
    features: ['T200 terry cotton top', 'Waterproof backing', 'Terry towel surface', '30cm deep, 360° elastic', 'Machine washable'],
    included: '1 × terry mattress protector (or the pack selected)',
    guide: MATTRESS_SIZES,
    care: 'Machine wash at 60°C. Tumble dry on low. Do not iron.',
    options: ['Size'],
    variants: matrix(
      [[...MATTRESS_SIZES.map((s) => s[0]), 'Pillow Protectors (pack of 4)']],
      bySize({ Single: 2.67, 'Small Double (4ft)': 3.25, Double: 3.45, King: 3.92, 'Super King': 4.33, 'Pillow Protectors (pack of 4)': 2.92 })
    ),
  },
  {
    slug: 'hollowfibre-duvet',
    category: 'duvets',
    name: 'Hollowfibre Duvet',
    subtitle: 'Warmth, comfort and quality, from 4.5 to 15 tog',
    kind: 'duvet',
    featured: true,
    description:
      'A lightweight, warm hollowfibre duvet in a white polypropylene cover. Choose a 4.5 tog for summer, 10.5 tog for all year round, or 13 and 15 tog for colder nights.',
    features: ['Hollowfibre filling', 'Corovin (polypropylene) cover', 'Available in 4 tog ratings', 'Lightweight and warm'],
    included: '1 × filled duvet',
    guide: DUVET_SIZES,
    care: 'Hand wash only. Air regularly to keep it fresh.',
    options: ['Size', 'Tog'],
    variants: matrix([DUVET_SIZES.map((s) => s[0]), ['4.5 Tog', '10.5 Tog', '13 Tog', '15 Tog']], ([size, tog]) => ({
      Single: { '4.5 Tog': 5.5, '10.5 Tog': 6.0, '13 Tog': 6.5, '15 Tog': 7.0 },
      Double: { '4.5 Tog': 6.5, '10.5 Tog': 7.0, '13 Tog': 7.5, '15 Tog': 8.0 },
      King: { '4.5 Tog': 7.5, '10.5 Tog': 8.0, '13 Tog': 8.5, '15 Tog': 9.0 },
      'Super King': { '4.5 Tog': 8.5, '10.5 Tog': 9.5, '13 Tog': 10.5, '15 Tog': 11.5 },
    }[size][tog])),
  },
  {
    slug: 'grey-microfibre-duvet',
    category: 'duvets',
    name: 'Grey Coverless Microfibre Duvet',
    subtitle: 'Soft microfibre cover, no duvet cover needed',
    kind: 'duvet',
    description:
      'A coverless duvet with a soft grey microfibre shell, so you can use it straight from the pack. Box-stitched to keep the hollowfibre filling evenly spread, and reversible for even wear.',
    features: ['Soft microfibre cover', 'Coverless design', 'Hollowfibre filling', 'Available in 3 tog ratings', 'Reversible'],
    included: '1 × grey microfibre filled duvet',
    guide: DUVET_SIZES.slice(1),
    care: 'Machine wash at 40°C in a large-capacity machine, or have it professionally laundered.',
    options: ['Size', 'Tog'],
    variants: matrix([['Double', 'King', 'Super King'], ['10.5 Tog', '13 Tog', '15 Tog']], ([size, tog]) => ({
      Double: { '10.5 Tog': 9.0, '13 Tog': 9.5, '15 Tog': 10.0 },
      King: { '10.5 Tog': 10.0, '13 Tog': 10.5, '15 Tog': 11.0 },
      'Super King': { '10.5 Tog': 10.5, '13 Tog': 11.0, '15 Tog': 11.5 },
    }[size][tog])),
  },
  {
    slug: 'chunky-ribbed-throw',
    category: 'throws-blankets',
    name: 'Chunky Ribbed Throw',
    subtitle: 'Ribbed chunky cord design, extra cosy',
    kind: 'throw',
    featured: true,
    description:
      'A thick, ribbed throw in soft brushed microfibre. Drape it over the end of the bed or keep it on the sofa for chilly evenings.',
    features: ['Soft brushed microfibre', 'Ribbed chunky design', 'Fade resistant', 'Machine washable'],
    included: '1 × chunky throw',
    guide: [['Medium', '150 × 200 cm'], ['Large', '200 × 240 cm']],
    care: 'Machine wash at 30°C. Tumble dry on low.',
    options: ['Size', 'Colour'],
    variants: matrix([['Medium', 'Large'], ['Mink', 'Light Grey', 'Dark Grey', 'Black', 'Navy', 'Emerald', 'Green', 'Burgundy']], bySize({ Medium: 5.1, Large: 6.54 })),
  },
  {
    slug: 'waterproof-pillow-protectors-4-pack',
    category: 'pillow-protectors',
    name: 'Waterproof Quilted Pillow Protectors (Pack of 4)',
    subtitle: 'Quilted, waterproof, zip closure',
    kind: 'pillow',
    description:
      'Keep pillows fresh and hygienic with a quilted, waterproof protector that zips closed. Sold in packs of four, in white or grey.',
    features: ['Waterproof protection', 'Quilted top', 'Breathable', 'Zip closure', 'Machine washable'],
    included: '4 × quilted waterproof pillow protectors',
    guide: [['Standard pillow', '50 × 75 cm']],
    care: 'Machine wash at 40°C. Tumble dry on low.',
    options: ['Colour'],
    variants: matrix([['White', 'Grey']], () => 4.0),
  },
  {
    slug: 'quilted-pillow-protectors-4-pack',
    category: 'pillow-protectors',
    name: 'Quilted Pillow Protectors (Pack of 4)',
    subtitle: 'Soft polycotton, non-waterproof, zip closure',
    kind: 'pillow',
    description:
      'Soft, breathable polycotton protectors that add a light quilted layer and keep pillows clean. Sold in packs of four.',
    features: ['Soft polycotton', 'Quilted top', 'Breathable', 'Hypoallergenic', 'Zip closure'],
    included: '4 × quilted non-waterproof pillow protectors',
    guide: [['Standard pillow', '50 × 75 cm']],
    care: 'Machine wash at 40°C. Tumble dry on low.',
    options: ['Colour'],
    variants: matrix([['White']], () => 2.8),
  },
  {
    slug: 'polycotton-cushion-cover',
    category: 'cushions-seat-pads',
    name: 'Polycotton Cushion Cover',
    subtitle: '18 × 18 inch, soft handfeel',
    kind: 'cushion',
    description: 'An easy-care polycotton cushion cover with a soft handfeel, for refreshing the sofa or bed in minutes.',
    features: ['Polycotton fabric', 'Soft handfeel', 'Fade resistant', 'Machine washable'],
    included: '1 × cushion cover (insert not included)',
    guide: [['One size', '18 × 18 in (45 × 45 cm)']],
    care: 'Machine wash at 30°C.',
    options: ['Colour'],
    variants: matrix([['Pink', 'Grey', 'Navy', 'Teal']], () => 1.54),
  },
  {
    slug: 'velvet-seat-pad',
    category: 'cushions-seat-pads',
    name: 'Velvet Seat Pad',
    subtitle: 'Soft velvet finish, comfortable seating',
    kind: 'seatpad',
    description: 'A padded seat pad with a soft velvet finish that makes dining and kitchen chairs comfier.',
    features: ['Soft velvet fabric', 'Padded comfort', 'Fade resistant', 'Easy care'],
    included: '1 × velvet seat pad',
    guide: [['One size', '40 × 40 cm']],
    care: 'Spot clean or hand wash cold.',
    options: ['Colour'],
    variants: matrix([['Golden', 'Brown', 'Maroon']], () => 2.92),
  },
  {
    slug: 'bear-paw-dog-bed',
    category: 'pet-beds',
    name: 'Bear Paw Dog Bed',
    subtitle: 'Cosy paw-shaped comfort for pets',
    kind: 'dogbed',
    featured: true,
    description:
      'A soft plush bed in a playful paw shape, with a non-slip base and durable stitching. Fully machine washable.',
    features: ['Soft plush fabric', 'Non-slip base', 'Durable stitching', 'Machine washable'],
    included: '1 × bear paw dog bed',
    guide: [['Medium', '50 × 50 cm'], ['Large', '70 × 70 cm']],
    care: 'Machine wash at 30°C. Air dry.',
    options: ['Size', 'Colour'],
    variants: matrix([['Medium', 'Large'], ['Grey', 'Silver', 'Coffee', 'Brown']], bySize({ Medium: 4.9, Large: 6.5 })),
  },
];

module.exports = { categories, products };
