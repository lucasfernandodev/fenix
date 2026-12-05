# Privacidade do Fenix

**O Fenix não tem servidor, conta, telemetria nem anúncios. Nada sai do seu navegador, a não ser quando você pede.**

## O que é guardado, e onde
Tudo no próprio navegador (IndexedDB e armazenamento da extensão): tags, descrições, anotações, miniaturas, grupos, sessões salvas, lixeira, backups, resultados de verificação, pesquisas recentes e opções. Os favoritos em si continuam sendo os do Chrome. O Fenix **não sincroniza** esses dados entre dispositivos; quem sincroniza os favoritos é a sincronização do próprio Chrome. Desinstalar a extensão apaga os dados dela; use **Exportar** ou **Backups** antes.

A imagem de fundo da Homepage e o estado do “Reorganizar” ficam só neste dispositivo e não entram em backup nem exportação.

## Quando há acesso à rede (sempre por ação sua ou por recurso que você ligou)
| Recurso | O que é enviado | Para onde |
|---|---|---|
| Miniaturas (og:image) | Pedido simples à página do favorito, sem cookies | O próprio site do favorito |
| Captura de miniatura | Abre a página numa janela temporária e fotografa | O próprio site do favorito |
| Verificação de links | HEAD/GET sem cookies à URL do favorito | O próprio site do favorito |
| Pesquisa `:g` / `:d` | Abre uma aba com o texto digitado | Google / DuckDuckGo |
| Ícones dos sites | Pedido ao cache de ícones do próprio Chrome | Chrome |

Nada disso roda sem a permissão “Acesso a todos os sites”, pedida só quando você usa o recurso (miniaturas e verificação de links). Favoritos e pastas marcados como “ignorar” e endereços da rede local (`localhost`, IPs privados) são pulados, a menos que você permita nas Configurações.

## Permissões
Estão explicadas, uma a uma, em **Configurações › Permissões**, onde as opcionais (`topSites`, `history`, `tabs` e acesso a todos os sites) podem ser removidas a qualquer momento.
- **Histórico (`history`)**: só para a busca `:h`. Nada do histórico é guardado.
- **Abas (`tabs`)**: endereço e título das abas, para sessões, “uma só nova aba” e “atualizar link no grupo”. Sessões guardam apenas endereço e título, nunca de janelas anônimas, e podem excluir domínios.
- **Aba atual (`activeTab` + `scripting`)**: só ao clicar no ícone, para ler título, descrição e texto selecionado da página que você vai salvar.

## Seus dados
Exportar (HTML ou backup completo), importar e baixar o diagnóstico (versão, estado do banco e permissões; sem favoritos nem URLs) estão em **Configurações › Dados e segurança** e **Importar e exportar**. Para apagar os dados, remova a extensão.
