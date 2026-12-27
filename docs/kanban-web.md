# Kanban no navegador

Escolha **Meu Kanban** na lista de salas para ver suas tarefas pessoais e as atribuídas a você. Use **Kanban** no cabeçalho de uma conversa para abrir o quadro daquela sala. O quadro tem uma página própria. Fechar o cartão, salvar ou voltar pelo navegador retorna ao quadro com o filtro preservado. Use **Voltar** no quadro para sair dele.

A coluna **Concluídas** começa em **Últimos 30 dias** e considera a data de conclusão. **Todas as concluídas** inclui também tarefas antigas sem data de conclusão registrada. O período não altera as três colunas de tarefas abertas.

No computador, arraste a partir de qualquer ponto do cartão de uma coluna aberta para qualquer outra coluna, inclusive **Concluídas**. No celular, mantenha o dedo sobre o cartão por um instante e arraste até a coluna ou até a opção na parte inferior. Deslize sem pausar para rolar a página. Um toque, clique ou Enter abre o editor de status e comentários. Os comentários da sala são compartilhados com os membros. Os pessoais ficam disponíveis apenas para o proprietário.

O cartão mostra os comentários, com autor e horário, e a data da última mudança registrada. Abra-o para consultar **Histórico de status**. Cada mudança entre as três colunas registra origem, destino, autor e horário do servidor, exibido na hora local do navegador. Comentar ou soltar na mesma coluna não cria uma transição. O histórico começa com a implantação do recurso, sem inferir datas para alterações anteriores.

| Status | Cor |
| --- | --- |
| Não iniciada | Cinza |
| Em andamento | Azul |
| Com pendência | Vermelho |
| Concluídas | Verde |

Arrastar para **Concluídas** registra a conclusão da mesma forma que a lista. Os cartões mostram a data de criação e, quando concluídos, a data de conclusão. As conclusões mais recentes aparecem primeiro. Para reabrir uma tarefa, use a lista. Abra um cartão concluído para consultar os comentários e o histórico. Ao reabrir, a tarefa recupera o último status de andamento. Sem registro de andamento, vale “Não iniciada”. No iOS, o quadro fica disponível a partir da compilação 23. O Android nativo permanece sem o quadro.

## Implantação e verificação

1. Antes da publicação, conferir o ponto de restauração conforme [operação e backup](operacao-fase-6.md). Validar primeiro em uma cópia isolada do TiDB. Comparar as contagens de usuários, tarefas pessoais, tarefas de sala, mensagens e associações antes e depois.
2. Usar o fluxo normal do servidor. O bootstrap existente usa `CREATE TABLE IF NOT EXISTS` para `taskProgress`, `taskComments` e `taskStageHistory`. A chave inclui o tipo de tarefa para separar IDs iguais. A mudança não requer importar dados, redefinir cadastros ou preencher tarefas antigas. O bootstrap anterior já inclui rotinas de preenchimento de nomes e responsáveis. Revisar os efeitos dessas rotinas na cópia.
3. Testar login existente, acesso de dois membros da mesma sala e recusa para um terceiro sem vínculo. Mudar o andamento e comentar, recarregar, conferir a segunda conta, concluir e reabrir. Repetir em tarefa pessoal e verificar privacidade. Confirmar que clientes nativos continuam listando e concluindo tarefas.
4. Se necessário, restaurar o deploy anterior no Render e manter as três tabelas do Kanban com os dados já salvos. Não excluir tabelas nem importar exportações antigas.
