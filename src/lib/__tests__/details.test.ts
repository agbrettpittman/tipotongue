import type { PersonDetail } from '@/db/types';

import { formatFieldValue, hasNothingToShow, metText } from '../details';

jest.mock('@/db/client', () => ({ db: jest.fn() }));

test('field values read as plain text, empty ones as nothing', () => {
  expect(formatFieldValue('list', '["Brown","Long"]')).toBe('Brown, Long');
  expect(formatFieldValue('multi_choice', '["Hiking"]')).toBe('Hiking');
  expect(formatFieldValue('date', '2025-04-10')).toBe('Apr 10, 2025');
  expect(formatFieldValue('long_text', '  Loves sailing\nand chess ')).toBe('Loves sailing\nand chess');
  expect(formatFieldValue('text', '   ')).toBeNull();
  expect(formatFieldValue('list', '[]')).toBeNull();
  // Saved as a list before the field was changed to single choice.
  expect(formatFieldValue('choice', '["Brown","Curly"]')).toBe('Brown, Curly');
  expect(formatFieldValue('text', '[work] call back')).toBe('[work] call back');
});

test('met reads as date and place', () => {
  expect(metText({ met_on: '2025-04-10', met_on_approx: 1, met_place: 'RLC' })).toBe('~Apr 2025 at RLC');
  expect(metText({ met_on: null, met_on_approx: 0, met_place: 'RLC' })).toBe('At RLC');
  expect(metText({ met_on: null, met_on_approx: 0, met_place: ' ' })).toBeNull();
});

test('someone with only a name has nothing to show', () => {
  const detail = {
    person: { name: 'Ava', description: null, notes: null, met_on: null, met_on_approx: 0, met_place: null, photo_path: null, phone_contact_id: null },
    tags: [],
    fields: [],
    links: [],
    interactions: [],
    rule: null,
  } as unknown as PersonDetail;
  expect(hasNothingToShow(detail, 0)).toBe(true);
  expect(hasNothingToShow(detail, 1)).toBe(false);
  expect(hasNothingToShow({ ...detail, person: { ...detail.person, description: 'Red hair' } }, 0)).toBe(false);
  expect(hasNothingToShow({ ...detail, fields: [{ value: 'Brown' }] } as unknown as PersonDetail, 0)).toBe(false);
});
