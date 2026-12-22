# Lily: regras de minutos por ciclo

## Modelo

Uma configuração só: `sites` e `warn`. Cada site da lista tem a própria regra de **X minutos a cada Y de tempo**.

```
Sites            X (minutos)    Y (ciclo)
  twitch.tv      10             1h
  youtube.com    10             1h
  x.com          5              30m
  tiktok.com     0              1h        sempre bloqueado
```

`periodMinutes` é uma das opções `30, 60, 120, 240, 480, 720, 1440` (30 min até 24h). `minutes` é um inteiro entre 0 e `periodMinutes - 1`.

| Estado | Condição | Libera |
|---|---|---|
| `always` | `minutes = 0` | nunca |
| `limit` | uso do ciclo atual ≥ `minutes × 60` segundos | em `cycle.start + periodMinutes × 60_000` |
| `free` | caso contrário | continua até o limite ou o fim do ciclo |

Minutos não usados expiram no fim do ciclo. O limite muda na hora; mudar `periodMinutes` zera o ciclo do site.

## Ciclo

O tempo é guardado em `storage.local.usage` como `{ cycles: { [domínio]: { start, used } } }`. A sessão ativa fica em `storage.session.session` como `{ domain, listed, start }`.

O ciclo resolvido para um site num instante `now`:

1. Se existe ciclo e `now < start + Y`, ele continua. Com sessão ativa no site, o uso é `used + max(0, now − max(session.start, cycle.start))`; sem sessão, é `used`. O fim é `start + Y`.
2. Se o ciclo expirou e a sessão atual está ativa no site:
   - se a sessão começou antes de `start + Y`, o novo ciclo começa em `start + Y` e o uso é o tempo desde essa virada;
   - senão, o novo ciclo começa em `session.start` e o uso é o tempo desde o início da sessão.
   O fim é `start + Y`.
3. Se o ciclo expirou e a sessão não está ativa no site, não há ciclo: o site está livre e o próximo uso começa um ciclo novo.

Assim o ciclo começa no primeiro uso depois de expirar. Se a aba continua ativa na virada, o novo ciclo começa exatamente na virada e não antes.

## Decisões

| Tema | Decisão |
|---|---|
| Tempo de uso | Conta com a aba ativa da janela em foco. Pausa após 60s sem input, exceto com mídia tocando na aba. |
| Foco do ciclo | Só a sessão ativa no site soma uso; trocar de aba, perder foco ou ficar ocioso pausa a contagem. Ao voltar, o ciclo retoma do ponto salvo. |
| Virada do ciclo | Ocorre por relógio, mesmo sem sessão ativa. O uso não chega a ser gravado para expirar: o ciclo vencido é descartado na próxima resolução. |
| Limite 0 | Sempre bloqueado, sem contagem e sem ciclo. |
| Mudança de regra | `minutes` passa a valer na hora. Mudar `periodMinutes` zera o ciclo do site. Remover o site também zera. |
| Site | Domínio + subdomínios. `m.youtube.com` conta como `youtube.com`. Bloqueio por caminho fica para depois. |
| Aviso | Notificação 1 min antes de o tempo da sessão ativa acabar, se `warn` estiver ligado. |
| Histórico | Um registro por dia em `storage.local`, chave `day:AAAA-MM-DD`, guardado por 84 dias. Guarda segundos por meia hora de cada site da lista, tempo total por domínio fora da lista e tentativas bloqueadas com motivo `always` ou `limit`. |
| Fora da lista | Conta com as mesmas regras de foco e ociosidade, por domínio sem `www.`, sem divisão por meia hora. Não tem regra nem ciclo, não entra no extrato. |
| Post isolado | Link de post do X (`/status/<id>`) ou do Instagram (`/p/`, `/reel/`, `/tv/`) mostra "Ver só este post" na tela de bloqueio. Link de perfil do Instagram (`/<user>`) mostra "Ver só este perfil", com o cabeçalho e a grade de posts recentes do embed de perfil. O post abre num iframe do embed oficial. Links do embed abrem em aba nova e caem no bloqueio. Um link que navega dentro do iframe deixa o quadro em branco, porque o X e o Instagram recusam iframe nas outras páginas. Não conta tempo nem libera o site. |
| Tentativa | Navegação para um site bloqueado que a Lily redireciona. Mudanças de estado com a aba já aberta não contam. O navegador pode avisar a mesma visita mais de uma vez, então avisos do mesmo site com menos de 1s entre eles contam como uma tentativa. |
| Migração | Configurações antigas (`schedule`, `quotaMinutes`, `followSchedule`, `escape`) são convertidas: cota 0 vira `minutes: 0, periodMinutes: 60`; cota positiva vira `minutes: min(cota, 1439), periodMinutes: 1440`; sites sem cota são ignorados. Uso diário antigo é descartado e começa vazio. |

## Arquitetura

| Parte | Responsabilidade |
|---|---|
| `background` | Único dono do uso (`usage` e `session`). Conta tempo por eventos, agenda alarmes, redireciona abas bloqueadas, notifica. |
| `options` | Único dono da configuração (`config`). A apresentação só aparece com a lista vazia. Grava direto no `storage.local` a cada mudança; ao mudar o período ou remover um site grava `config` e `usage` na mesma chamada. |
| `week` | Página da semana: total, coluna de pontos por dia, tabela de sites por dia, mapa por hora, sites fora da lista e extrato em PNG de 1080 × 1350. Escolher um site destaca os dados dele nos três blocos, sem mudar o total. Só lê o histórico. Grava a configuração ao adicionar um site. |
| `popup` | Só lê. Abre lendo o storage em uma chamada, sem esperar o background. |
| `blocked` | Mostra a contagem para o novo ciclo, um campo de até 60 pontos com uso, pausa e momento atual do ciclo, e a regra. Volta sozinha para a URL quando o site libera. Mostra um post do X ou do Instagram, ou um perfil do Instagram, pelo embed oficial, sem liberar o site. |
| `lib/rules` | Funções puras: dado config, uso, sessão e horário, devolve o estado de cada site. Usadas por todas as partes. |
| `lib/usage` | Resolve e grava ciclos por domínio; limpa ciclo ao remover ou trocar o período. |
| `lib/history` | Lê e grava os registros diários. Só o background grava. Apaga registros com mais de 84 dias na primeira gravação de cada dia. |
| `lib/week` | Funções puras que resumem uma semana: totais, dia mais pesado, pontos por dia, maior bloco de uso, tentativas por hora e domínios fora da lista. O valor do ponto é o menor entre 5, 10, 15, 30 e 60 min que mantém o maior dia em até 32 pontos. |
| `lib/receipt` | Desenha o extrato da semana num canvas. |
| `lib/journal` | Registro em `storage.local.journal`, últimos 300 eventos. Só o background grava: virada do dia, site bloqueado ou liberado, storage inválido. Grava só quando algo muda. |
| `lib/diagnostics` | Monta o relatório que as opções copiam: relógio com fuso, ciclos, sessão, estado de cada site, alarmes e journal, tudo em hora local com offset. |

## Background e alarmes

O background do Firefox MV3 é descarregado quando fica ocioso. Por isso a contagem guarda o início da sessão em `storage.session` e soma o tempo decorrido quando algo muda: troca de aba, foco, ociosidade, alarme de 1 min, navegação ou alteração no storage.

Ao reconciliar, o background:

1. carrega `config`, `usage` e `session` (sessões inválidas são descartadas e registradas no journal);
2. grava o tempo da sessão anterior no ciclo do site, se ela estava num site da lista;
3. grava no histórico diário o trecho da sessão anterior, limitado ao dia atual;
4. detecta a aba ativa, o domínio e a ociosidade para abrir a próxima sessão (se o site não estiver bloqueado);
5. grava `usage` e `session`;
6. registra mudanças de estado no journal;
7. redireciona abas abertas em sites bloqueados para `blocked.html?u=<url>`;
8. agenda os alarmes.

Alarmes:

- `tick`: período de 1 min, sempre ativo, como rede de segurança.
- `limit`: instante em que o tempo restante da sessão ativa na aba atual acaba; é recalculado a cada reconciliação.
- `warn`: `limit − 1 min`, quando `warn` está ligado e o aviso ainda está no futuro.

A navegação para um site bloqueado também é interceptada em `webNavigation.onBeforeNavigate`: o status é calculado com o uso salvo mais o tempo da sessão ativa até o instante da navegação, a aba vai para a página de bloqueio e a tentativa entra no histórico do dia.

A página de bloqueio recalcula o estado a cada segundo com o relógio local e volta para a URL original assim que o site fica livre, sem depender de mensagem do background.
