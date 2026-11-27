# Fluxograma e Grade horária - Automação

Aplicativo interativo para acompanhamento do **Fluxograma Curricular** e planejamento da **Grade Horária** do curso de **Engenharia de Controle e Automação (GAUT — CEFET/RJ)**, baseado na **Estrutura Curricular 2017/2** e na oferta de turmas **2026.2**.

## Funcionalidades

- **Fluxograma interativo (1º ao 10º Período + Optativas):**
  - Todas as **63 disciplinas obrigatórias** e **12 optativas** ofertadas em 2026.2.
  - Setas em SVG destacando automaticamente cadeias de **pré-requisitos** e matérias **desbloqueadas**.
  - Desbloqueio automático por disciplinas concluídas e por **mínimo de créditos pagos**.
  - Botão **Concluir período** em cada coluna, **Modo Marcação Rápida** e botão **Limpar seleções**.
- **Monte sua Grade (2026.2):**
  - Grade semanal completa (`07:00` às `22:20`, `SEG` a `SEX`, tempos `M1`–`N5`).
  - Detecção automática de **choques de horário** e soma de créditos/carga horária.
- **Catálogo de Turmas 2026.2:**
  - Todas as **278 turmas** (GAUT + outros cursos) com filtros por período, tipo, curso, turno, conflito e elegibilidade.
- **Progresso & Estrutura:**
  - Painel de progresso por período, acompanhamento das **90h mínimas de optativas**, **Modo Escuro (Tema Preto)**, salvamento automático local e **Backup / Importar (`.json`)**.

## Como usar no computador

1. Dê um duplo clique em **`Abrir_Fluxograma.bat`** para abrir em janela própria de aplicativo no Windows (Edge/Chrome).
2. Ou abra diretamente **`index.html`** no navegador.

## Fluxo de trabalho com Git

Depois de fazer qualquer alteração nos arquivos do projeto:

```powershell
git add .
git commit -m "Descreva o que você mudou"
git push
```
