import { csvCell, leadsToCsv, leadsCsvFilename } from '@/lib/leadsCsv';

test('quotes cells holding commas, quotes or line breaks', () => {
  expect(csvCell('plain')).toBe('plain');
  expect(csvCell('Kaur, Khushleen')).toBe('"Kaur, Khushleen"');
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell('a\nb')).toBe('"a\nb"');
  expect(csvCell(null)).toBe('');
  expect(csvCell(0)).toBe('0');
});

test('keeps spreadsheet formulas from running', () => {
  expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
  expect(csvCell('+91 98765')).toBe("'+91 98765");
  expect(csvCell('@cmd')).toBe("'@cmd");
});

test('writes a header and one line per prospect', () => {
  const csv = leadsToCsv([
    {
      full_name: 'Aditi Attri', email: 'aditi@example.com', stage: 'MEETING', is_lead: true,
      lead_score_summary: { lead_score: 47.6 }, tags: ['hot', 'q4'], custom_fields: { budget_max: 5000 },
    },
  ]);
  const [header, row, end] = csv.split('\r\n');
  expect(header.startsWith('Name,Email,Phone,Job title')).toBe(true);
  expect(row).toBe('Aditi Attri,aditi@example.com,,,,MEETING,Lead,48,5000,,,,hot; q4,,,,,');
  expect(end).toBe('');
});

test('names the file with the date', () => {
  expect(leadsCsvFilename(new Date('2026-12-04T10:00:00Z'))).toBe('prospects_2026-12-04.csv');
});
