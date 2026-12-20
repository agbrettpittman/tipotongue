import { pickerCircles, planCircleLog, searchCircles } from '../circles';

const church = { id: 'c', name: 'Church', suggested: 1 };
const grace = { id: 'g', name: 'Grace Church', suggested: 0 };
const hs = { id: 'h', name: 'HS', suggested: 0 };

test('pickers show suggested circles plus any already chosen', () => {
  expect(pickerCircles([church, grace, hs], [])).toEqual({ shown: [church], hidden: 2 });
  expect(pickerCircles([church, grace, hs], ['h'])).toEqual({ shown: [church, hs], hidden: 1 });
});

test('circle search matches anywhere in the name, ignoring case', () => {
  expect(searchCircles([church, grace, hs], ' CH ')).toEqual([church, grace]);
  expect(searchCircles([church, grace, hs], 'grace  church')).toEqual([grace]);
  expect(searchCircles([church, grace, hs], '')).toEqual([church, grace, hs]);
});

test('joining and leaving circles are logged', () => {
  expect(planCircleLog([church], [hs], [])).toEqual({ add: ['Joined HS', 'Left Church'], remove: [] });
  expect(planCircleLog([church], [church], [])).toEqual({ add: [], remove: [] });
});

test('a change undone the same day removes that entry instead', () => {
  expect(planCircleLog([], [church], [{ id: 'e1', note: 'Left Church' }])).toEqual({ add: [], remove: ['e1'] });
  expect(planCircleLog([church], [], [{ id: 'e2', note: 'Joined Church' }])).toEqual({ add: [], remove: ['e2'] });
});
