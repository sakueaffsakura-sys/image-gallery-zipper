# Restauração inteligente de arte

## Objetivo
Evitar que a automação cubra desenhos, texturas ou objetos existentes atrás das letras, usando reconstrução por IA somente quando realmente necessário.

## Alterações
- Durante a leitura do capítulo, classificar cada fala como fundo simples ou arte complexa atrás da escrita.
- Em fundos simples, manter o preenchimento local atual, rápido e fiel à cor do balão.
- Quando houver linhas, textura, personagem ou objeto atrás das letras, enviar somente um pequeno recorte para restauração por IA.
- Usar uma margem de contexto para a IA entender o desenho, mas recolocar apenas o miolo necessário, protegendo bordas e áreas vizinhas.
- Depois da restauração, aplicar a tradução dentro da área segura já detectada, sem aumentar ou deslocar o balão.
- Mostrar no progresso quando uma área estiver sendo reconstruída.

## Verificação
- Testar um balão com fundo uniforme e confirmar que nenhuma restauração por IA é chamada.
- Testar texto sobre desenho/textura e confirmar que o objeto é reconstruído antes da tradução.
- Confirmar que bordas, páginas unidas e áreas fora do texto permanecem intactas.
