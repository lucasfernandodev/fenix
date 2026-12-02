# Testes manuais por versão

O que **não foi verificado** em cada versão (ou só foi verificado em parte). Marque `[x]` ao testar. Tudo o que não está aqui foi coberto por testes automáticos (vitest) e/ou pelo Chromium real em `e2e/`.

Como testar: `chrome://extensions` → modo desenvolvedor → "Carregar sem compactação" na pasta do `fenix-extension.zip` extraído. Use um perfil com favoritos de verdade (faça backup antes).

## 0.1.0 — base, dados e segurança
> Lista reconstruída de memória após a perda do contexto; revise.
- [ ] Tema "Sistema" acompanha o tema do sistema operacional ao vivo (trocar o tema do SO com a aba aberta).
- [ ] Menu lateral das Configurações em janela estreita (< 700 px): rolagem interna, grupo ativo destacado.
- [ ] Tela de proteção de dados após **limpar dados do site** da extensão de verdade (chrome://settings → dados de sites): deve bloquear e exigir `CONTINUAR`.
- [ ] "Apagar tudo" (digitando `APAGAR`) em Configurações › Dados e segurança.
- [ ] Pedido de armazenamento persistente (`navigator.storage.persist`) em um Chrome com perfil real.

## 0.2.0 — sincronização, CRUD, tags, lixeira
- [ ] Aparência da página Lixeira (lista, datas, caminho de origem) e das Configurações › Sincronização e › Lixeira.
- [ ] Desfazer após **excluir pasta** e após **exclusão em lote** (só testado em unidade/serviço).
- [ ] Teclado nos diálogos: Esc fecha, Enter salva, foco volta ao botão que abriu, Tab não escapa do diálogo.
- [ ] Sincronização com **muitos favoritos** (milhares) e importação de favoritos pelo Chrome (Gerenciador do Chrome → importar): conferir tempo e ausência de duplicados/laços.
- [ ] Ação "Manter na lixeira" (`sync.onNativeDelete = keep`): excluir no Chrome e conferir que o item nunca some sozinho após a retenção.
- [ ] Conferência periódica (alarme) após o Chrome ficar horas com o service worker dormindo.
- [ ] Favoritos com `chrome://`, `javascript:` e `file://` (entram? são ignorados?).
- [ ] Migração do banco v1 → v2 com um perfil que já usava a 0.1.0 (instalar a 0.1.0, criar dados, atualizar para a 0.2.0+).

## 0.3.0 — Gerenciar: lista, miniaturas, arraste, Reorganizar
- [ ] **Arrastar no layout empilhado** (janela < 900 px): só a medida/empilhamento foi verificada, não o arraste.
- [ ] **Teclado nos painéis**: setas, Shift+setas, Home/End, Enter, Espaço, Backspace/Alt+↑, Delete, Ctrl+A (implementado, não exercitado no Chromium).
- [ ] **Mac**: Option para copiar ao arrastar.
- [ ] Arrastar no modo **Miniaturas** (só o modo Lista e Reorganizar foram arrastados); indicador de inserção lateral entre cartões.
- [ ] Painel com **tag** como local (seletor "Tag"), e soltar itens sobre painel em tag/busca (deve recusar).
- [ ] Copiar **pasta** pela interface (o serviço é testado; a interface não foi exercitada) e o "Desfazer" da cópia.
- [ ] Mover **pasta** arrastando para outro painel / para aba; recusa de ciclo (pasta dentro dela mesma) com feedback visual.
- [ ] Ícones reais dos sites (no teste headless só aparece o globo padrão).
- [ ] Pastas com **centenas de itens**: rolagem e velocidade do arraste.
- [ ] Persistência do Reorganizar (abas e painel ativo) após **reiniciar o Chrome**.
- [ ] Foco/leitor de tela: rótulos dos painéis, abas e itens.

### Pendências conhecidas da 0.3.0 (previstas no guia, ainda não feitas)
- Confirmação ao copiar mais de 50 itens para a mesma pasta.
- Aviso com "Detalhes" (caminho completo da origem) depois de mover/copiar.
- Indicador do cursor "Mover"/"Copiar" no ponteiro (hoje há a etiqueta "Mover/Copiar" no cabeçalho do painel).

## 0.3.1 — Voltar, árvore recolhível, contagem recursiva
- [ ] Voltar depois de **trocar de aba** de local e voltar à aba (o histórico é por aba, não persiste ao recarregar).
- [ ] Árvore: setas do teclado (esquerda/direita para recolher/expandir) **não existem ainda**; só clique na seta e duplo clique.
- [ ] Árvore com **centenas de pastas**: velocidade ao expandir.
- [ ] Soltar um item em pasta **recolhida** da árvore (o alvo é a linha; a pasta não expande sozinha ao passar por cima).
