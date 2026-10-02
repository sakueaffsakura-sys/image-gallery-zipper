# Editor contínuo com super automação

## Objetivo
Transformar a tela mostrada na referência em um estúdio de capítulo: todas as imagens ficam unidas verticalmente na área central, e a página ativa pode ser editada sem sair desse fluxo.

## Experiência
- Exibir o capítulo inteiro, na ordem, sem espaços entre as páginas.
- Destacar discretamente a página ativa e colocar o canvas editável exatamente no lugar dela.
- Clicar em outra página salva a atual e ativa a escolhida, mantendo a posição da rolagem.
- Manter as ferramentas à esquerda e propriedades à direita durante todo o capítulo.
- Adicionar “Super automação” no cabeçalho do editor, com traduzir capítulo, pausar, repetir falhas e progresso por página.
- Mostrar em cada página os estados: aguardando, traduzindo, pronta ou revisar.
- Ao concluir uma página automaticamente, atualizar a imagem no fluxo sem fechar o editor.

## Implementação técnica
- Adaptar `ImageEditor` para receber a lista completa do capítulo e renderizar páginas estáticas ao redor do canvas da página ativa.
- Reutilizar o salvamento PNG atual antes de trocar de página, evitando perda de texto, balões, pincel ou restauração aplicada.
- Reaproveitar a automação sequencial já existente no painel principal; apenas expor seus controles e progresso dentro do editor, sem duplicar chamadas de IA.
- Manter as setas de página, atalhos e botão de salvar como alternativas rápidas.
- Ajustar o layout responsivo para telas menores, preservando a rolagem contínua e os painéis laterais.

## Verificação
- Importar pelo menos três imagens e confirmar que ficam coladas no centro.
- Editar a primeira, clicar diretamente na segunda e confirmar que a primeira foi salva.
- Executar, pausar e retomar a automação, verificando estados e atualização das imagens.
- Confirmar navegação, exportação e ausência de erros no desktop e em tela menor.
