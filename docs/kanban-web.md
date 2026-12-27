# Kanban no navegador

Abra **Tarefas** em uma sala ou **Minhas Tarefas** e escolha **Kanban**. O quadro segue os filtros das listas e mostra apenas tarefas abertas. Selecione um cartão ou a bolinha da lista para alterar o status, comentar ou fazer ambos. Os comentários da sala são compartilhados com os membros. Os pessoais ficam disponíveis apenas para o proprietário.

| Status | Cor |
| --- | --- |
| Não iniciada | Cinza |
| Em andamento | Azul |
| Com pendência | Vermelho |

A conclusão continua na lista. O histórico de comentários pode ser consultado na aba de concluídas. Ao reabrir, a tarefa recupera o último status de andamento. Sem registro de andamento, vale “Não iniciada”. O cliente Capacitor não exibe o quadro.

## Implantação e verificação

1. Antes da publicação, conferir o ponto de restauração conforme [operação e backup](operacao-fase-6.md). Validar primeiro em uma cópia isolada do TiDB. Comparar as contagens de usuários, tarefas pessoais, tarefas de sala, mensagens e associações antes e depois.
2. Usar o fluxo normal do servidor. O bootstrap existente cria duas tabelas com `CREATE TABLE IF NOT EXISTS`, `taskProgress` e `taskComments`. A chave inclui o tipo de tarefa para separar IDs iguais. A mudança não requer importar dados, redefinir cadastros ou preencher tarefas antigas. O bootstrap anterior já inclui rotinas de preenchimento de nomes e responsáveis. Revisar os efeitos dessas rotinas na cópia.
3. Testar login existente, acesso de dois membros da mesma sala e recusa para um terceiro sem vínculo. Mudar o andamento e comentar, recarregar, conferir a segunda conta, concluir e reabrir. Repetir em tarefa pessoal e verificar privacidade. Confirmar que clientes nativos continuam listando e concluindo tarefas.
4. Se necessário, restaurar o deploy anterior no Render e manter as duas novas tabelas com os dados já salvos. Não excluir tabelas nem importar exportações antigas.
