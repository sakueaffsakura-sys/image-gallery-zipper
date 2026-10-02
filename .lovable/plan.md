# Super automação adaptativa por páginas

## Objetivo
Tornar a análise mais estável em capítulos contínuos, evitando cortes de fala e alterações no formato dos balões.

## Alterações
- Analisar duas páginas consecutivas por vez.
- Se a segunda página terminar com fala cortada, repetir a análise incluindo a terceira página.
- Mostrar na faixa roxa se a análise está usando 2 ou 3 páginas.
- Separar a área apagada da área segura para a tradução, mantendo bordas e formato do balão intactos.
- Ajustar automaticamente fonte, quebra de linha, ângulo e alinhamento sem aumentar o balão.
- Manter sons, placas, logos e arte fora dos balões sem alterações.

## Verificação
- Testar pares normais e um trio com fala cortada.
- Confirmar que o texto não ultrapassa a área segura e que as páginas continuam unidas.
- Confirmar compilação e ausência de erros no editor.
