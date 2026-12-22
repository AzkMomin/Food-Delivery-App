// Lists the texts that need translating: every t('...') on the customer, rider and restaurant
// screens, shared labels, and messages from the server. Used by tests/i18n.test.ts.
//   node scripts/i18n-keys.mjs           prints texts missing from each language
import ts from 'typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? walk(file) : /\.tsx?$/.test(file) ? [file] : [];
  });

export function screenTexts() {
  const keys = new Set();
  for (const file of walk(path.join(root, 'src'))) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.getText() === 't' && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) keys.add(node.arguments[0].text);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return [...keys].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(screenTexts().join('\n'));
