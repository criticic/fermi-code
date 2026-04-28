import chalk from 'chalk';
import { TUI, SelectList, type SelectItem } from '@mariozechner/pi-tui';

/** Show a model selector overlay and return the selected model ID. */
export async function showModelSelector(
  tui: TUI,
  models: SelectItem[],
  currentModel: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    const theme = {
      selectedPrefix: chalk.cyan,
      selectedText: chalk.white.bold,
      description: chalk.gray,
      scrollInfo: chalk.gray,
      noMatch: chalk.gray,
    };

    const list = new SelectList(models, 10, theme);
    list.setSelectedIndex(models.findIndex((m) => m.value === currentModel));

    list.onSelect = (item) => {
      overlay.hide();
      tui.hideOverlay();
      resolve(item.value);
    };
    list.onCancel = () => {
      overlay.hide();
      tui.hideOverlay();
      resolve(null);
    };

    const overlay = tui.showOverlay(list, {
      width: '60%',
      minWidth: 40,
      maxHeight: 12,
      anchor: 'center',
    });
  });
}
