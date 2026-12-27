# Concurso de Texturas

## Arquivos

- `index.html`, `style.css`, `app.js` e `config.js` formam o site.
- `modelo-frente.png` e `modelo-verso.png` são as referências do personagem exibidas na página, com links para baixar cada imagem.
- `setup.sql` cria o armazenamento compartilhado no Supabase.

## Testar

Abra `index.html` em um navegador. Sem configuração, o site funciona em modo de demonstração, com dados locais e prazo de sete dias contado da primeira visita naquele navegador. Outros visitantes não veem esses dados. Para testar todos os recursos, publique em HTTPS ou use um servidor local.

## Publicar com votos compartilhados

1. Crie um projeto Supabase dedicado ao concurso.
2. Em Authentication, habilite **Allow anonymous sign-ins**.
3. No SQL Editor, execute `setup.sql` uma vez. O prazo compartilhado começa nesse momento e termina sete dias depois. Execute próximo da divulgação.
4. Em `config.js`, preencha `supabaseUrl` com a URL do projeto e `supabaseKey` com a chave pública publishable ou anon. Nunca coloque a chave secret ou service_role no site.
5. Crie um repositório no GitHub e envie os arquivos desta pasta à raiz. Em Settings → Pages, escolha Deploy from a branch, selecione a branch e a pasta / (root). Abra o endereço HTTPS fornecido pelo GitHub.

## Aprovar desenhos

O filtro NSFWJS inicia a triagem em segundo plano quando a imagem é escolhida. O envio não espera o carregamento do filtro. Se a triagem já tiver sinalizado a imagem, o envio é interrompido. Se ainda estiver carregando ou falhar, o envio pode continuar. No modo compartilhado, toda inscrição começa pendente e o organizador precisa revisar e aprovar cada imagem no Supabase antes de ela aparecer na galeria. A triagem pode falhar, especialmente com desenhos estilizados, e pode ser contornada.

No Table Editor, abra `texture_entries`. A coluna `image` contém uma imagem em data URL. Para visualizá-la sem publicar o conteúdo, copie a célula e cole na ferramenta local `revisar.html`, abrindo esse arquivo no navegador. Após revisar, altere `approved` para true na linha correspondente. Para rejeitar, mantenha false ou exclua a inscrição. Faça a revisão antes do encerramento para que os participantes tenham tempo de votar.

## Regras e limites

- Uma inscrição e um voto por sessão anônima no modo compartilhado. Limpar os dados do navegador ou usar outro dispositivo pode criar uma nova sessão. Para um concurso com prêmio, use identificação de participantes e medidas adicionais contra votos duplicados.
- O servidor define o prazo e impede inscrições e votos após o encerramento. A página muda para fundo preto e mostra o vencedor. Em empate, vence a inscrição mais antiga. Sem votos, não há vencedor.
- O filtro usa bibliotecas externas carregadas pela internet. Se não carregar, o envio continua e a aprovação humana continua necessária no modo compartilhado.
- O site mostra imagens da textura aplicada ao personagem. Ele não edita arquivos 3D nem gera mapas UV. Disponibilize seu arquivo UV separadamente se precisar dele.
