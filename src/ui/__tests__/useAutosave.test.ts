import { act, createElement } from 'react';

import { useAutosave } from '../useAutosave';

type Root = { render: (node: React.ReactNode) => void; unmount: () => void };
// The React Native preset can't run in the jsdom environment, so give React DOM its own document.
const { JSDOM } = jest.requireActual<{ JSDOM: new () => { window: { document: Document } } }>('jsdom');
const { document } = new JSDOM().window;
Object.assign(globalThis, { document });
const { createRoot } = jest.requireActual<{ createRoot: (el: Element) => Root }>('react-dom/client');

let root: Root;
let box: ReturnType<typeof useAutosave>;
const onSave = jest.fn();

function Box({ value }: { value: string }) {
  const result = useAutosave(value, onSave);
  // eslint-disable-next-line react-hooks/globals
  box = result;
  return null;
}

const load = (value: string) => act(() => root.render(createElement(Box, { value })));
const type = (text: string) => act(() => box.change(text));
const pause = () => act(() => jest.advanceTimersByTime(600));
const leave = () => act(() => box.blur());

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  onSave.mockClear();
  root = createRoot(document.createElement('div'));
  load('');
});

afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});

test('keeps a trailing space when the trimmed value is loaded back', () => {
  type('blonde ');
  pause();
  expect(onSave).toHaveBeenLastCalledWith('blonde ');
  load('blonde');
  expect(box.text).toBe('blonde ');
});

test('an older save arriving late does not replace newer text', () => {
  type('blonde');
  pause();
  type('blonde hair');
  pause();
  load('blonde');
  expect(box.text).toBe('blonde hair');
});

test('shows the stored value after leaving the box', () => {
  type('blonde ');
  pause();
  load('blonde');
  leave();
  expect(box.text).toBe('blonde');
  load('brown');
  expect(box.text).toBe('brown');
});

test('leaving mid-pause saves and keeps the text until it is stored', () => {
  type('blonde ');
  leave();
  expect(onSave).toHaveBeenCalledWith('blonde ');
  expect(box.text).toBe('blonde ');
  load('blonde');
  expect(box.text).toBe('blonde');
});

test('saves on unmount', () => {
  type('blonde');
  act(() => root.unmount());
  expect(onSave).toHaveBeenCalledWith('blonde');
  root = createRoot(document.createElement('div'));
});
