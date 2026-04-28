import chalk from 'chalk';

export const LOGO = [
  chalk.cyan.bold('  ███████╗███████╗██████╗ ███╗   ███╗██╗'),
  chalk.cyan.bold('  ██╔════╝██╔════╝██╔══██╗████╗ ████║██║'),
  chalk.cyan.bold('  █████╗  █████╗  ██████╔╝██╔████╔██║██║'),
  chalk.cyan.bold('  ██╔══╝  ██╔══╝  ██╔══██╗██║╚██╔╝██║██║'),
  chalk.cyan.bold('  ██║     ███████╗██║  ██║██║ ╚═╝ ██║██║'),
  chalk.cyan.bold('  ╚═╝     ╚══════╝╚═╝  ╚═╝╚═╝     ╚═╝╚═╝'),
];

export function modelLine(model: string): string {
  return `  ${chalk.gray('model')}  ${model}`;
}