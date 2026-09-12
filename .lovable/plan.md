# ZipShot — estúdio de tradução de quadrinhos

## Visual e organização
- Renovar a galeria e o editor com fundo preto, detalhes roxos e contraste legível.
- Organizar o editor em área central para a página, ferramentas e painel de propriedades, adaptando o espaço em telas menores.
- Preservar importação por links e computador, ordenação e download ZIP com as imagens editadas.

## Balões e texto
- Criar balões de fala, pensamento, grito e caixas de narração, com preenchimento, borda e cauda ajustáveis.
- Selecionar, mover, redimensionar, duplicar e excluir textos e balões.
- Girar textos em qualquer ângulo, com ajuste numérico e controles de alinhamento, largura, entrelinha, cor e contorno.
- Incluir uma biblioteca de fontes carregadas de verdade, focadas em mangá, manhwa e comics, com prévia e suporte a acentos em português.
- Acrescentar zoom, conta-gotas, camadas e desfazer/refazer para as edições.

## Tradução e restauração por IA
- Analisar o balão selecionado antes de editar, mostrando original, tradução revisável e fonte provável (não uma identificação garantida).
- Melhorar a tradução para português brasileiro com contexto da cena, tom dos personagens e glossário informado pelo usuário.
- Restaurar a região selecionada removendo a escrita e reconstruindo desenho, textura e cores com IA de imagem.
- Mostrar uma prévia da restauração com aceitar/cancelar, sem substituir a arte original automaticamente; resultados podem precisar de retoques.
- Mostrar progresso e erros reais, mantendo a imagem e o texto quando uma solicitação falhar.

## Detalhes técnicos
- Ativar Lovable Cloud para as funções de IA; manter as chaves e chamadas no servidor.
- Usar `openai/gpt-6-astra` com Responses API em streaming para análise e tradução, e modelo de edição de imagem para reconstrução.
- Separar arte original, alterações e objetos editáveis; exportar a composição final sem marcas de seleção.
- Carregar fontes antes da renderização e exportação para manter a aparência no PNG e ZIP.

## Verificação
- Testar criação e edição de balões, rotação de texto, histórico, importação e exportação.
- Fazer chamadas reais de tradução e reconstrução, conferindo respostas e tratamento de falhas.
- Conferir o visual e as interações em tamanhos de tela diferentes.
