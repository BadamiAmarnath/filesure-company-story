// samples.js: the sample files behind the "Empty", "Broken" and "Very long" buttons.
// Each sample is { label, name, text() }, where text() gives the file as a string.

// A small file with many kinds of mistakes. Good rows are kept; bad rows are left out with a reason.
const BROKEN = {
  company: 'Broken Sample Traders Private Limited',
  note: 'A made-up file with mistakes in it, to show how the page handles them.',
  filings: [
    { id: 'B01', form: 'Incorporation', filed: '2018-05-14', directors: ['Asha Verma', 'Ravi Menon'], capital_inr: 100000 },
    { id: 'B02', form: 'Accounts', financial_year: '2018-19', filed: '2019-10-21', unit: 'lakhs', revenue: 40.5, profit: 2.1 },
    { id: 'B03', form: 'Accounts', financial_year: '2019-20', filed: '31/02/2021', unit: 'lakhs', revenue: 52, profit: 3 },          // there is no 31 February
    { id: 'B04', form: 'Accounts', financial_year: '2020-21', filed: '2021-11-02', unit: 'thousands', revenue: 6100, profit: 350 }, // unknown unit
    { id: 'B05', form: 'Accounts', financial_year: '2021-22', filed: '2022-10-30', unit: 'lakhs', revenue: '71.2', profit: 4.4 },   // revenue written as text
    { id: 'B06', form: 'Accounts', financial_year: '2023-24', filed: '2023-12-01', unit: 'lakhs', revenue: 95, profit: 6 },        // filed before that year ended
    { id: 'B07', form: 'Annual return', financial_year: '0022-23', filed: '2023-11-20', shareholders: 4 },                          // mistyped year
    { form: 'Director joined', filed: '2020-01-05', name: 'Name Without Id' },                                                      // no id
    { id: 'B09', filed: '2020-02-10', name: 'Kiran Shah' },                                                                         // no kind of filing
    null,                                                                                                                          // empty row
    { id: 'B11', form: 'Accounts', financial_year: '2022-23', filed: '2023-10-28', unit: 'lakhs', revenue: 88.25, profit: -5.2 },
    { id: 'B12', form: 'Director joined', filed: '05/03/2021', name: 'Kiran Shah' },                                                // 5 March or 3 May?
    { id: 'B13', form: 'Loan repaid', filed: '2022-02-01', lender: 'City Co-operative Bank', amount_inr: 2500000 },                 // no such loan registered
    { id: 'B14', form: 'Charge modified', filed: '2022-03-10' },                                                                   // a kind the page doesn't know
    { id: 'B02', form: 'Accounts', financial_year: '2018-19', filed: '2019-10-21', unit: 'lakhs', revenue: 45, profit: 2.1 },      // same id, different figures
    { id: 'B16', form: 'Annual return', financial_year: '2022-23', filed: '2023-11-25', shareholders: 'four' },                     // not a number
  ],
};

// A very long file: about 1,000 rows over 29 years, long names, and one word too long to fit on a phone.
function longText() {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // the same "random" numbers every time
  const pick = list => list[Math.floor(random() * list.length)];
  const pad = n => String(n).padStart(2, '0');
  const day = (year, month) => `${year}-${pad(month)}-${pad(1 + Math.floor(random() * 28))}`;
  const slashed = iso => iso.split('-').reverse().join('/');   // "2019-10-29" → "29/10/2019"
  let count = 0;
  const id = () => `L${String(++count).padStart(4, '0')}`;

  const first = ['Venkata Lakshmi Narasimha', 'Sri Satya Sai Ramachandra', 'Mohammed Abdul Rahman', 'Anantha Padmanabha', 'Gurpreet Kaur', 'Thirumalai Srinivasa'];
  const last = ['Subrahmanya Sarma Bhamidipati', 'Venkataraghavan Iyengar', 'Chattopadhyay', 'Kunnathur Ramaswamy', 'Siddiqui Qureshi', 'Dhillon Sandhu'];
  const lenders = [
    'The Greater Bombay Co-operative Urban Development and Infrastructure Finance Bank Limited, Fort Branch',
    'Western Maharashtra Rural Agricultural and Small Industries Development Co-operative Credit Society',
  ];

  const filings = [];
  let revenue = 14;   // lakhs
  for (let y = 1996; y <= 2024; y++) {
    const fy = `${y}-${pad((y + 1) % 100)}`;
    if (y !== 2008) {   // one year with no accounts
      revenue *= 1.06 + random() * 0.14;
      filings.push({ id: id(), form: 'Accounts', financial_year: fy, filed: day(y + 1, 10), unit: 'lakhs',
        revenue: Math.round(revenue * 100) / 100, profit: Math.round(revenue * (random() * 0.16 - 0.03) * 100) / 100 });
    }
    const ret = { id: id(), form: 'Annual return', financial_year: fy, filed: day(y + 1, 11), shareholders: 2 + Math.floor(random() * 60) };
    filings.push(ret);
    if (y % 7 === 0) filings.push({ ...ret });   // the same row typed twice
    for (let k = 0; k < 24; k++) {
      const filed = day(y, 4 + Math.floor(random() * 9));
      filings.push({ id: id(), form: random() < 0.55 ? 'Director joined' : 'Director left',
        filed: random() < 0.3 ? slashed(filed) : filed,   // some dates written day/month/year
        name: `${pick(first)} ${pick(last)}` });
    }
    for (let k = 0; k < 4; k++) {
      const loan = { form: 'Loan registered', lender: pick(lenders), amount_inr: (5 + Math.floor(random() * 95)) * 100000 };
      filings.push({ id: id(), ...loan, filed: day(y, 4 + k) });
      filings.push({ id: id(), ...loan, form: 'Loan repaid', filed: day(k === 0 ? y - 1 : y + 1, 4 + k) });   // some dated too early
    }
  }
  return JSON.stringify({
    company: 'Sahyadri Valley Agro Foods, Cold Chain Logistics, Packaging and Allied Export Import Trading Company of ' +
      'Western Maharashtra and Goa (formerly SahyadriValleyAgroFoodsAndColdChainLogisticsPrivateLimited) Private Limited',
    note: 'A made-up file that is very long on purpose, to show the page stays usable.',
    filings,
  });
}

export const SAMPLES = [
  { label: 'Empty', name: 'the Empty sample', text: () => '' },
  { label: 'Broken', name: 'the Broken sample', text: () => JSON.stringify(BROKEN, null, 2) },
  { label: 'Very long', name: 'the Very long sample', text: longText },
];
