import {
  Editor,
  Container,
  Markdown,
  Text,
  type Component,
  matchesKey,
  Key,
} from '@mariozechner/pi-tui';
import { markdownTheme } from './themes.js';

/** Component that renders exact lines without wrapping or padding. */
export class ExactLines implements Component {
  constructor(private lines: string[]) {}
  render(_width: number): string[] {
    return this.lines;
  }
  invalidate(): void {}
}

/** Editor subclass that handles app-level shortcuts like Ctrl+C. */
export class AppEditor extends Editor {
  private onInterrupt?: () => void;

  setOnInterrupt(handler: () => void): void {
    this.onInterrupt = handler;
  }

  override handleInput(data: string): void {
    if (matchesKey(data, Key.ctrl('c'))) {
      this.onInterrupt?.();
      return;
    }
    super.handleInput(data);
  }
}

/** Component that shows a user message. */
export class UserMessageComponent extends Container {
  constructor(text: string) {
    super();
    this.addChild(new Markdown(`**You:** ${text}`, 0, 0, markdownTheme));
  }
}
