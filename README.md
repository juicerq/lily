<img src="public/icon.svg" width="64" height="64" alt="Logo da Lily">

# Lily

Português · [English](README.en.md) · [Español](README.es.md)

Só X minutos de cada site a cada Y de tempo.

Extensão para Firefox e Zen, com interface em português do Brasil, inglês e espanhol, visual monocromático e dados guardados no próprio navegador. Feita com Svelte 5, TypeScript e WXT.

[Baixar a última versão](https://github.com/juicerq/lily/releases/latest) · [Regras e arquitetura](docs/spec.md) · [Licença MIT](LICENSE)

![Configurações da Lily com minutos por ciclo, regras por site e preferências](docs/images/options.png)

O idioma acompanha o navegador, com inglês para idiomas não suportados. Datas usam o idioma da interface; horários continuam em 24 horas, no fuso local, e a semana começa na segunda-feira.

## Como funciona

Defina quanto tempo cada site pode ocupar em um ciclo: por exemplo, 10 minutos de YouTube a cada 1h. O ciclo começa no primeiro uso depois que o ciclo anterior expirou. Quando os 10 minutos acabam, a Lily bloqueia o site até completar a hora; os minutos que você não usou expiram.

- **Regra por site:** X minutos a cada Y de tempo, com ciclos de 30 min, 1h, 2h, 4h, 8h, 12h ou 24h. X precisa ser menor que Y. Um limite de 0 mantém o site sempre bloqueado.
- **Ciclo sob demanda:** começa no primeiro uso depois do ciclo anterior. Se a aba continua ativa na virada, o novo ciclo começa exatamente na virada.
- **Tempo de uso:** conta na aba ativa da janela em foco. Pausa após 60s sem interação, exceto com mídia tocando.
- **Avisos:** notificação 1 min antes de o tempo de um site acabar.

### Semana

A página da semana abre com o total e uma coluna de pontos por dia, em que cada ponto vale alguns minutos. A tabela mostra o tempo e as tentativas bloqueadas de cada site em cada dia, e o mapa mostra em que horas isso aconteceu. Clique num site para destacar só os dados dele. O extrato vira uma imagem PNG para baixar ou copiar, só com os sites da lista.

![Página da semana com colunas de pontos por dia, tabela por site e dia, mapa de horas e recibo em PNG](docs/images/week.png)

Abra pelo popup ou pelas configurações. O histórico guarda as últimas 12 semanas.

### Na barra do navegador

O popup mostra o tempo restante da aba atual no ciclo, com um ponto por minuto em limites de 5 a 30 minutos, a regra de cada site e quando o próximo ciclo começa.

<img src="docs/images/popup.png" width="340" alt="Popup da Lily com 6 minutos restantes no Twitch neste ciclo e a regra de 10 minutos a cada 1 hora">

### Quando é hora de parar

A tela de bloqueio mostra a contagem para o próximo ciclo, quanto tempo do ciclo é uso e quanto é pausa, e explica a regra do site. Se alguém mandou um post do X ou do Instagram, "Ver só este post" mostra só aquele post, sem feed e sem liberar o site. Um perfil do Instagram abre do mesmo jeito, com "Ver só este perfil".

![Tela de bloqueio do YouTube com contagem para o novo ciclo, pontos de uso e pausa do ciclo e opção de fechar a aba](docs/images/blocked.png)

As capturas usam a interface real da extensão com dados de exemplo.

## Instalar

### Zen

1. Baixe o arquivo `.xpi` em [Releases](https://github.com/juicerq/lily/releases/latest).
2. Em `about:config`, defina `xpinstall.signatures.required` como `false` para permitir o pacote sem assinatura.
3. Em `about:addons`, abra a engrenagem → **Instalar extensão de um arquivo** e escolha o `.xpi`.

Depois da primeira instalação, o navegador consulta o [`updates.json`](updates.json) para buscar novas versões publicadas neste repositório.

### Firefox

A extensão requer Firefox 140 ou mais novo.

## Privacidade

Configurações, contadores de uso, histórico das últimas 12 semanas e registro de diagnóstico ficam no armazenamento local do navegador. O histórico inclui o tempo por domínio dos sites fora da lista, para a página da semana sugerir novos sites; ele nunca sai do navegador e o extrato em imagem mostra só os sites da lista. A extensão não envia esses dados a servidores, não usa analytics e inclui as fontes no pacote. O navegador consulta o GitHub para atualizar a versão instalada pelo `.xpi`.

As permissões permitem observar abas e navegações para contar uso e redirecionar sites bloqueados, detectar ociosidade, agendar alarmes de limite e aviso, guardar dados e exibir avisos. Detalhes do funcionamento estão na [especificação](docs/spec.md).

## Licença

Código sob a [licença MIT](LICENSE). As fontes Doto e Space Mono são distribuídas sob a SIL Open Font License; os respectivos textos estão em [`public/fonts`](public/fonts).
