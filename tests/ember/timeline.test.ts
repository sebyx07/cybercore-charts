// @vitest-environment happy-dom
/**
 * The cyberChart modifier with the timeline chart.
 */

import { destroy as destroyDestroyable } from '@ember/destroyable';
import { run } from '@ember/runloop';
import { afterEach, expect, it, vi } from 'vitest';

import { TimelineChart } from '../../src/charts/TimelineChart';
import CyberChartModifier from '../../src/ember';
import { mount, press, resetDocument } from '../helpers/dom';

afterEach(resetDocument);

it('renders a timeline, forwards its events and destroys it', () => {
  const element = mount();
  const onCreated = vi.fn();
  const onBarClick = vi.fn();
  const data = [{ label: 'api', items: [{ start: 0, end: 5 }] }];
  const named = { data, animate: false, onCreated, onBarClick };
  const modifier = new CyberChartModifier(
    {} as never,
    { positional: ['timeline'], named } as never
  );

  modifier.modify(element, ['timeline'] as never, named);
  expect(onCreated.mock.calls[0]?.[0]).toBeInstanceOf(TimelineChart);
  press(element.querySelector('[data-item="0"]') as Element, 'Enter');
  expect(onBarClick).toHaveBeenCalledOnce();

  run(() => destroyDestroyable(modifier));
  expect(element.childNodes).toHaveLength(0);
});
