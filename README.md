# Transcrever Offline

Transcreva gravações no navegador. A interface em português fica em / e a inglesa em /en/. Selecione o idioma falado no arquivo ou no microfone antes de começar. O texto permanece no idioma original. Abra um arquivo, use o microfone ou experimente o áudio de exemplo. Revise cada trecho com o áudio e salve o resultado em TXT, SRT ou VTT. O áudio e o texto não são enviados ao servidor. Por padrão, os arquivos ficam só na aba. Ative o salvamento local para voltar a ouvir e editar depois de recarregar a página.

A lista de idiomas oferece português do Brasil e inglês. As gravações de exemplo vêm do Google FLEURS. As fontes e as licenças estão em [NOTICE.md](NOTICE.md).

**English** — Transcribe Brazilian Portuguese or English audio locally in your browser. Run `npm run prepare:models` and `npm start`, then open [localhost](http://127.0.0.1:4178/). Enable offline access before disconnecting. The examples are public recordings. Audio and edits stay in your browser. Optional local history is shared with anyone using the same browser profile.

The optional links to the paid service open a new tab with a fixed campaign and placement. They do not send audio, filenames or transcripts. Analytics are disabled in this repository.

Os links para o serviço pago abrem uma nova aba com a identificação da campanha e da posição do link. Nenhum áudio, nome de arquivo ou texto da transcrição acompanha o link. Para usar o serviço online, escolha novamente o arquivo.

## Executar localmente

Use Node.js 22.18 ou superior, na raiz do repositório.

```sh
npm run prepare:models
npm start
```

Abra [http://127.0.0.1:4178/](http://127.0.0.1:4178/). O primeiro comando prepara todos os pacotes no servidor local (cerca de 1,3 GB) e verifica os arquivos com SHA-256. O navegador baixa apenas os recursos comuns e o pacote selecionado (cerca de 34 a 43 MiB no primeiro uso). Ele reutiliza os arquivos que já estiverem corretos. O servidor só escuta na interface local, serve arquivos pré-definidos e não recebe uploads. Não há dependências npm para execução.

Clique em **Preparar uso offline** ou inicie a primeira transcrição. Aguarde **Pronto para uso offline**. Para testar, desligue a rede e recarregue a mesma URL no mesmo perfil. A remoção do cache ou a troca de perfil ou porta exige reabrir o servidor. A instalação depende de Service Workers e espaço no navegador. O modelo é carregado por um Worker novo a cada transcrição. O botão Cancelar encerra o Worker.

## Limites desta versão

- Um áudio de até 10 minutos e 50 MiB por vez. O navegador decodifica todo o arquivo em memória. Prefira gravações curtas em aparelhos com pouca memória.
- O formato precisa ser compatível com Web Audio no navegador usado. A gravação exige MediaRecorder e permissão para o microfone. Mantenha a aba ativa.
- A gravação é transcrita depois de parar. O idioma é manual. A amostra usa o idioma da página. Antes de desconectar, prepare cada idioma e confirme o nome ao lado do estado de disponibilidade. Não há identificação de falantes. Revise nomes, números e pontuação.
- A edição altera o texto dos trechos e mantém os tempos originais. SRT e VTT ignoram trechos vazios. A substituição em lote diferencia maiúsculas de minúsculas. É possível desfazer até 30 edições durante a revisão.
- O histórico opcional usa IndexedDB, sem sincronização. O áudio e o texto persistem no mesmo perfil e endereço até a exclusão ou limpeza dos dados. Outras pessoas com acesso ao perfil podem abri-los. Use “Meus arquivos” para excluir a cópia local. Em caso de falha de armazenamento, baixe o texto antes de sair.

## Página e metadados

O servidor monta o HTML inicial em pages.mjs com os metadados de discovery.mjs. Os arquivos pt-shell.html e en-shell.html compartilham o fluxo de trabalho com as páginas de cada idioma. As páginas de WhatsApp em /transcrever-audio-whatsapp/ e Voice Memos em /en/voice-memo-to-text/ têm guias próprios. Apenas as duas páginas iniciais têm links hreflang recíprocos. O título, a descrição e as perguntas visíveis alimentam os dados estruturados. A prévia local usa noindex. Para conferir localmente os endereços de https://offline.example.org, use o comando abaixo. O mapa XML inclui todas as páginas, com versões de idioma apenas para as páginas iniciais.

```sh
npm run preview:free
```

Inspecione o HTML, /robots.txt, /sitemap.xml e /preview.png em http://127.0.0.1:4183/. O comando configura PUBLIC_ORIGIN e gera metadados de produção. O servidor continua restrito a conexões locais. Isso não publica o site. Em outro terminal, execute `CHANNEL=chrome node tests/e2e/seo.mjs` para verificar as páginas.

## Desenvolvimento e testes

Arquivos estáticos em site/, sem etapa de compilação. Reinicie o servidor após editar os arquivos. Abra /update em uma nova aba para atualizar sem recarregar uma gravação em andamento. A versão do cache deriva do conteúdo servido. Use PORT para alterar a porta.

```sh
npm test
npm ci
npx playwright install chromium
# Com o servidor local ativo em outro terminal
npm run e2e
# Alternativa com o Google Chrome instalado
CHANNEL=chrome npm run e2e
CHANNEL=chrome node tests/e2e/languages.mjs
node tests/languages.mjs
```

O teste de navegador usa um perfil temporário e um fluxo de áudio simulado. Não precisa do microfone físico. É possível passar caminhos de arquivos de teste após `npm run e2e --`. Use somente gravações de teste. Consulte os [cenários](tests/e2e/TEST-CATALOG.md).

## Origem e licença

© 2026 colaboradores do Transcrever Offline. Código deste projeto sob [GPL-3.0-or-later](COPYING), sem garantia. Consulte [créditos, fontes e materiais para distribuição](NOTICE.md). A distribuição inclui o código-fonte da aplicação e do mecanismo. Os pesos e o WebAssembly não fazem parte do histórico Git.

## Configuração da versão pública

A configuração usa um domínio de exemplo, sem rotas de produção ou credenciais. As estatísticas ficam desativadas. O site hospedado configura o código público do PVUV e a origem em site/visits.js. Para ativar contagem de visitas em uma instalação própria, defina os valores públicos de siteId e siteOrigin e informe seus visitantes. Não inclua chaves privadas no navegador.

## Distribuição

Execute `npm run prepare:models` e `PUBLIC_ORIGIN=https://offline.example.org node release.mjs` (substitua pela sua origem HTTPS) com Node.js 22.18 ou posterior e tar em um diretório sem dist. O código do aplicativo inclui o script de publicação e o manifesto com as versões dos modelos.

Para testar o Worker com Wrangler 4.151.3 execute `node publish-models.mjs --local` e `wrangler dev --local`. Para publicar, configure um bucket privado próprio em wrangler.jsonc (JSON sem comentários), ajuste o nome do Worker e o domínio, carregue os recursos com `node publish-models.mjs --remote` e confira as chaves e os tamanhos antes de implantar. Não envie gravações de usuários ao bucket.

O navegador usa o idioma da gravação para selecionar o pacote. Os pacotes, os modelos auxiliares e o WebAssembly são servidos no mesmo domínio. Cada objeto no R2 e no cache de borda usa o hash da versão. O navegador verifica o SHA-256 e guarda o conteúdo em cache para o uso offline. A preparação local para desenvolvimento mantém os arquivos originais em site/assets.

## Download e retomada

A primeira preparação usa o idioma selecionado, dois arquivos WebAssembly e dois modelos auxiliares. A barra mede os bytes desses recursos. O tempo restante usa as velocidades recentes do pacote e dos arquivos auxiliares. A instalação dos recursos da página termina em uma etapa separada.

O navegador salva blocos de 512 KiB, separados pelo SHA-256 do arquivo. Ao retomar, solicita apenas o restante com Range e If-Range. Só promove o arquivo ao cache de uso offline após conferir tamanho e SHA-256. Ao recarregar a página, selecione de novo a gravação ou retome pelo botão de download do idioma. A gravação em andamento fica apenas na aba. Se o navegador apagar os dados do site, será necessário baixar os arquivos de novo.

O artefato público não inclui pacotes de código.
