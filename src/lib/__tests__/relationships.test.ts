import { planRelationships, sideOf } from '../relationships';

test('several people get the same relationship to one person', () => {
  const rows = planRelationships('josh', ['ana', 'ben', 'cal'], 'friend', 'friend', []);
  expect(rows).toEqual([
    { a_id: 'josh', b_id: 'ana', a_label_id: 'friend', b_label_id: 'friend' },
    { a_id: 'josh', b_id: 'ben', a_label_id: 'friend', b_label_id: 'friend' },
    { a_id: 'josh', b_id: 'cal', a_label_id: 'friend', b_label_id: 'friend' },
  ]);
});

test('Me is always stored on the a side with labels kept the right way round', () => {
  // On Josh's page: Me is Josh's brother, and Josh is my brother.
  expect(planRelationships('josh', [null], 'brother', 'brother', [])).toEqual([
    { a_id: null, b_id: 'josh', a_label_id: 'brother', b_label_id: 'brother' },
  ]);
  // On Mia's page: Me is Mia's boss, Mia is my employee.
  const [row] = planRelationships('mia', [null], 'employee', 'boss', []);
  expect(row).toEqual({ a_id: null, b_id: 'mia', a_label_id: 'boss', b_label_id: 'employee' });
  expect(sideOf(row, null)).toEqual({ other: 'mia', selfLabel: 'boss', otherLabel: 'employee' });
  expect(sideOf(row, 'mia')).toEqual({ other: null, selfLabel: 'employee', otherLabel: 'boss' });
});

test('skips self-links and duplicates, including mirror images and repeats in one batch', () => {
  const existing = [{ a_id: 'liam', b_id: 'ava', a_label_id: 'boyfriend', b_label_id: 'girlfriend' }];
  const rows = planRelationships('ava', ['ava', 'liam', 'zoe', 'zoe'], 'girlfriend', 'boyfriend', existing);
  expect(rows).toEqual([{ a_id: 'ava', b_id: 'zoe', a_label_id: 'girlfriend', b_label_id: 'boyfriend' }]);
});

test('different labels for the same pair are a separate relationship', () => {
  const existing = [{ a_id: 'ava', b_id: 'liam', a_label_id: 'friend', b_label_id: 'friend' }];
  expect(planRelationships('liam', ['ava'], 'coworker', 'coworker', existing)).toHaveLength(1);
});

test('each side reads its own label', () => {
  const r = { a_id: 'ava', b_id: 'liam', a_label_id: 'girlfriend', b_label_id: 'boyfriend' };
  expect(sideOf(r, 'ava')).toEqual({ other: 'liam', selfLabel: 'girlfriend', otherLabel: 'boyfriend' });
  expect(sideOf(r, 'liam')).toEqual({ other: 'ava', selfLabel: 'boyfriend', otherLabel: 'girlfriend' });
});
