/** Ajudantes compartilhados pelos e2e. A árvore de pastas do Gerenciar começa recolhida (desde a 0.3.1). */
module.exports.expandAll = async (page) => {
  for (let k = 0; k < 5; k++) {
    const t = page.locator('.tree-twisty[aria-expanded=false]'); const n = await t.count(); if (!n) break;
    for (let i = n - 1; i >= 0; i--) await t.nth(i).click();
    await new Promise((r) => setTimeout(r, 150));
  }
};
