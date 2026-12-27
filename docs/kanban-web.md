# Kanban no navegador

Abra **Tarefas** em uma sala ou **Minhas Tarefas** e escolha **Kanban**. O quadro segue os filtros das listas e mostra as tarefas abertas e uma quarta coluna de consulta para as concluídas. Selecione um cartão ou a bolinha da lista para alterar o status, comentar ou fazer ambos. Os comentários da sala são compartilhados com os membros. Os pessoais ficam disponíveis apenas para o proprietário.

No computador, arraste o cartão entre as três colunas de tarefas abertas. No celular, arraste pela alça no canto do cartão e solte sobre a coluna ou a opção na parte inferior. O restante do cartão continua disponível para rolar a tela. Também é possível abrir o cartão pelo teclado e escolher o status no editor.

O cartão mostra os comentários, com autor e horário, e a data da última mudança registrada. Abra-o para consultar **Histórico de status**. Cada mudança entre as três colunas registra origem, destino, autor e horário do servidor, exibido na hora local do navegador. Comentar ou soltar na mesma coluna não cria uma transição. O histórico começa com a implantação do recurso, sem inferir datas para alterações anteriores.

| Status | Cor |
| --- | --- |
| Não iniciada | Cinza |
| Em andamento | Azul |
| Com pendência | Vermelho |
| Concluídas (consulta) | Verde |

A conclusão e a reabertura continuam na lista. A coluna Concluídas não aceita arrastar e soltar. Abra um cartão concluído para consultar os comentários e o histórico. Ao reabrir, a tarefa recupera o último status de andamento. Sem registro de andamento, vale “Não iniciada”. O cliente Capacitor não exibe o quadro.

## Implantação e verificação

1. Antes da publicação, conferir o ponto de restauração conforme [operação e backup](operacao-fase-6.md). Validar primeiro em uma cópia isolada do TiDB. Comparar as contagens de usuários, tarefas pessoais, tarefas de sala, mensagens e associações antes e depois.
2. Usar o fluxo normal do servidor. O bootstrap existente usa `CREATE TABLE IF NOT EXISTS` para `taskProgress`, `taskComments` e `taskStageHistory`. A chave inclui o tipo de tarefa para separar IDs iguais. A mudança não requer importar dados, redefinir cadastros ou preencher tarefas antigas. O bootstrap anterior já inclui rotinas de preenchimento de nomes e responsáveis. Revisar os efeitos dessas rotinas na cópia.
3. Testar login existente, acesso de dois membros da mesma sala e recusa para um terceiro sem vínculo. Mudar o andamento e comentar, recarregar, conferir a segunda conta, concluir e reabrir. Repetir em tarefa pessoal e verificar privacidade. Confirmar que clientes nativos continuam listando e concluindo tarefas.
4. Se necessário, restaurar o deploy anterior no Render e manter as três tabelas do Kanban com os dados já salvos. Não excluir tabelas nem importar exportações antigas.
