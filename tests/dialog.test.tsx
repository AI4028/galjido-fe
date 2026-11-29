import { render } from '@testing-library/react-native';
import * as React from 'react';

// On web, @rn-primitives/dialog renders Title and Description as plain DOM
// elements. React DOM throws on a style *array* ("Failed to set an indexed
// property on CSSStyleDeclaration"), which blanked the whole app when the
// order-cancel confirmation opened. Capture the props they receive.
const mockReceived: {
  title?: unknown;
  titleProps?: Record<string, unknown>;
  description?: unknown;
  content?: {
    onOpenAutoFocus: (event: unknown) => void;
    onCloseAutoFocus: (event: unknown) => void;
  };
} = {};

jest.mock('@rn-primitives/slot', () => ({ Slot: jest.fn() }));
jest.mock('@/providers/app-provider', () => ({ useApp: () => ({ settings: { language: 'ko' } }) }));

jest.mock('@/components/ui/native-only-animated-view', () => ({
  NativeOnlyAnimatedView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => ({
  FadeIn: {
    duration: () => ({ reduceMotion: () => ({}) }),
    delay: () => ({ reduceMotion: () => ({}) }),
  },
  FadeOut: { duration: () => ({ reduceMotion: () => ({}) }) },
  ReduceMotion: { System: 'system' },
}));
jest.mock('react-native-screens', () => ({
  FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@rn-primitives/dialog', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Root: ({ children }: { children: React.ReactNode }) => children,
    Trigger: ({ children }: { children: React.ReactNode }) => children,
    Portal: ({ children }: { children: React.ReactNode }) => children,
    Close: ({ children }: { children: React.ReactNode }) => children,
    Overlay: ({ children }: { children: React.ReactNode }) => children,
    Content: (props: NonNullable<typeof mockReceived.content> & { children: React.ReactNode }) => {
      mockReceived.content = props;
      return props.children;
    },
    Title: (props: { style?: unknown; children?: React.ReactNode }) => {
      mockReceived.title = props.style;
      mockReceived.titleProps = props;
      return <Text>{props.children}</Text>;
    },
    Description: (props: { style?: unknown; children?: React.ReactNode }) => {
      mockReceived.description = props.style;
      return <Text>{props.children}</Text>;
    },
    useRootContext: () => ({ onOpenChange: () => {} }),
  };
});

// eslint-disable-next-line import/first
import { Platform } from 'react-native';
import { DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

describe('dialog text styles', () => {
  it('passes a single style object to the title, keeping caller styles', async () => {
    await render(<DialogTitle style={{ color: 'red' }}>이 주문을 취소할까요?</DialogTitle>);
    expect(Array.isArray(mockReceived.title)).toBe(false);
    expect(mockReceived.title).toMatchObject({ fontSize: 20, lineHeight: 28, color: 'red' });
  });

  it('passes a single style object to the description, keeping caller styles', async () => {
    await render(<DialogDescription style={{ color: 'blue' }}>설명</DialogDescription>);
    expect(Array.isArray(mockReceived.description)).toBe(false);
    expect(mockReceived.description).toMatchObject({ fontSize: 16, lineHeight: 26, color: 'blue' });
  });
});

// Just the DOM the dialog's focus handling reads; the RN preset cannot run jsdom.
class FakeElement {
  attributes: Record<string, string> = {};
  isConnected = true;
  rects = 1;
  focused = 0;
  constructor(attributes: Record<string, string> = {}) {
    Object.assign(this.attributes, attributes);
  }
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name: string) {
    return name in this.attributes;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  getClientRects() {
    return Array.from({ length: this.rects });
  }
  focus() {
    this.focused++;
    page.activeElement = this;
  }
}
const page = {
  activeElement: null as FakeElement | null,
  elements: {} as Record<string, FakeElement>,
  headings: [] as FakeElement[],
  getElementById(id: string) {
    return this.elements[id] ?? null;
  },
  querySelectorAll() {
    return this.headings;
  },
};
function focusEvent(target?: FakeElement) {
  return {
    target,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

describe('dialog focus on web', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    Object.assign(global, { HTMLElement: FakeElement, document: page });
    page.elements = {};
    page.headings = [];
  });
  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    delete (global as { document?: unknown }).document;
    delete (global as { HTMLElement?: unknown }).HTMLElement;
  });

  it('is a level 2 heading', async () => {
    await render(<DialogTitle>최근 검색어를 지울까요?</DialogTitle>);
    expect(mockReceived.titleProps).toMatchObject({ role: 'heading', 'aria-level': 2 });
  });

  it('opens on its title, then returns to the control that opened it', async () => {
    const trigger = new FakeElement();
    const title = new FakeElement();
    page.elements['dialog-title'] = title;
    page.activeElement = trigger;
    await render(<DialogContent>{null}</DialogContent>);

    const open = focusEvent(new FakeElement({ 'aria-labelledby': 'dialog-title' }));
    mockReceived.content!.onOpenAutoFocus(open);
    expect(open.defaultPrevented).toBe(true);
    expect(page.activeElement).toBe(title);
    expect(title.attributes.tabindex).toBe('-1');

    const close = focusEvent();
    mockReceived.content!.onCloseAutoFocus(close);
    expect(close.defaultPrevented).toBe(true);
    expect(page.activeElement).toBe(trigger);
  });

  it('keeps the description linked unless the dialog asks to read it only in order', async () => {
    page.elements['dialog-title'] = new FakeElement();
    const linked = new FakeElement({
      'aria-labelledby': 'dialog-title',
      'aria-describedby': 'dialog-description',
    });
    const view = await render(<DialogContent>{null}</DialogContent>);
    mockReceived.content!.onOpenAutoFocus(focusEvent(linked));
    expect(linked.getAttribute('aria-describedby')).toBe('dialog-description');

    const unlinked = new FakeElement({
      'aria-labelledby': 'dialog-title',
      'aria-describedby': 'dialog-description',
    });
    await view.rerender(<DialogContent linkDescription={false}>{null}</DialogContent>);
    mockReceived.content!.onOpenAutoFocus(focusEvent(unlinked));
    expect(unlinked.getAttribute('aria-describedby')).toBeNull();
    expect(page.activeElement).toBe(page.elements['dialog-title']);
  });

  it('returns to the screen heading when the opening control is gone', async () => {
    const removedLine = new FakeElement();
    const hiddenHeading = new FakeElement();
    hiddenHeading.rects = 0;
    const heading = new FakeElement();
    page.headings = [hiddenHeading, heading];
    page.activeElement = removedLine;
    await render(<DialogContent>{null}</DialogContent>);
    mockReceived.content!.onOpenAutoFocus(focusEvent(new FakeElement()));

    removedLine.isConnected = false;
    mockReceived.content!.onCloseAutoFocus(focusEvent());
    expect(page.activeElement).toBe(heading);
    expect(hiddenHeading.focused).toBe(0);
  });
});
