# Chatask para iOS 1.1 (24)

## Antes da viagem

1. Entre com internet no iPhone. Abra as salas que deseja consultar e aguarde o carregamento.
2. Na lista de salas, toque em **Tarefas offline**. Confira a última consulta e procure as tarefas pelo nome da sala ou pelo texto. O app também carrega as tarefas pessoais e atribuídas a você.
3. Faça um teste com o modo avião. A tela offline abre quando o aparelho detecta a falta de rede. Também é possível abri-la manualmente, por exemplo, no Wi-Fi do avião sem acesso à internet.

## Durante a viagem

Toque em uma tarefa disponível para ajustar a descrição, trocar o status, concluir ou comentar. Toque em **Salvar no iPhone**. A tela mostra as pendências. Uma nova tarefa pessoal pode ser criada com descrição e prioridade média. Ela fica disponível para outras edições depois de sincronizada.

Chat, criação de tarefas de sala por mensagem, gestão de membros, exclusões, IA e relatórios continuam dependendo da internet. Não desinstale o app nem limpe o armazenamento enquanto houver alterações pendentes.

## Ao recuperar o sinal

Mantenha o app aberto ou volte a abri-lo. Finalize qualquer edição em andamento. O app tenta sincronizar automaticamente ao recuperar a rede e ao voltar para a tela. Também há um botão **Sincronizar**. Aguarde a indicação de conexão com zero pendências. Se a sessão expirou, entre na mesma conta. As tarefas pessoais continuam privadas. Membros com acesso à sala veem as alterações compartilhadas na próxima consulta do quadro ou da lista. O histórico usa o horário do servidor no envio.

Se houver conflito, confira as duas versões. Escolher a própria alteração tenta reenviar os campos editados. Descartar elimina as mudanças locais pendentes daquela tarefa, inclusive comentários. Se o envio de um comentário ou criação ficou sem confirmação, confira a tarefa no app antes de tentar novamente.

## Implementação e validação

A função está restrita ao iOS. O WebView mantém uma cópia reduzida das tarefas e a fila por usuário no armazenamento local. O envio usa a sessão validada pelo servidor, sem cookies de outra identidade. A aplicação consulta o estado atual antes de gravar. As rotas existentes não oferecem comparação e gravação atômicas entre dispositivos. Edições simultâneas no intervalo entre a leitura e a gravação ainda podem conflitar. As operações com resposta incerta ficam para revisão no caso de criação e comentários.

O pacote foi validado com verificação de tipos, 38 testes automatizados e testes em navegador com ponte nativa simulada e dados fictícios. O teste de desconexão cobriu recarregamento, criação pessoal, comentário e status compartilhados, reconexão e conflito. Recomenda-se validar em dois aparelhos com uma sala de teste antes de ampliar a distribuição.
