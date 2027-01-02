# WhatsApp IA no Chatask Web

## Vincular

1. Saia e entre de novo com e-mail e senha no Chatask Web. O login direto é necessário para manter a lista de grupos fora de sessões de troca de identidade ou convite.
2. Na lista de salas, abra WhatsApp IA. Em um computador, clique em Gerar QR Code. O código é privado. Não envie a ninguém.
3. No WhatsApp do telefone, abra Aparelhos conectados e escolha Conectar um aparelho. Leia o QR exibido pelo Chatask.
4. Selecione a sala que administra e o grupo desejado. O serviço só registra texto novo a partir da confirmação. Não importa histórico, áudio ou anexos. Comunidades e grupos detectados com mensagens temporárias não são oferecidos.
5. Informe os participantes, avalie as permissões para o processamento externo e confirme o vínculo. Há suporte para uma conta e um grupo de cada vez. Após a conexão, a revisão também funciona no navegador do celular.

## Revisar

Às 19h05 de Brasília, o servidor tenta analisar os textos recebidos até as 19h exclusivas. Mensagens das 19h em diante entram no período seguinte. A primeira janela começa na confirmação do vínculo. Acompanhe a conexão. Falhas de rede e trocas de sessão podem deixar lacunas. Não há recuperação garantida.

Confira as abas Novas tarefas, Kanban e Decisões. Revise descrição, responsável e trechos de evidência. Em caso de nome ambíguo, escolha a pessoa correta. O servidor revalida a sala, o responsável e a situação da tarefa antes de aplicar uma decisão. As conclusões usam a data convencional do Chatask. Mudanças de etapa incluem comentário e histórico. Nenhuma mensagem é enviada ao grupo.

Desconectar remove relatórios, fila de mensagens, sessão e vínculo desta integração, preservando as tarefas aprovadas. Confira também os aparelhos conectados no próprio WhatsApp.

## Privacidade e operação

Baileys é uma integração não oficial. O aparelho vinculado pode acessar outras conversas e existe risco de restrição da conta. O Chatask seleciona apenas texto do grupo confirmado. Os nomes da sala, as tarefas abertas e o texto selecionado são tratados pela IA via OpenRouter. A IA pode errar. Não compartilhe dados que não possam ser tratados por esse serviço.

O processo Node.js existente no Render usa uma instância e a conexão habitual com TiDB. Não requer WAHA, máquina local ou outro serviço. WA_CHAT_EMAIL identifica o cadastro autorizado. WA_DEVICE_KEY guarda 32 bytes aleatórios, em hexadecimal, somente no Render. Não substituir essa chave em um redeploy, pois ela é necessária para ler os dados da integração. O código da sessão, as mensagens temporariamente armazenadas e os relatórios usam criptografia autenticada. Identificadores e metadados do vínculo e tarefas aprovadas seguem as permissões do banco. A captura textual é apagada após a análise bem-sucedida. Trechos de evidência permanecem no relatório. A limpeza de relatórios antigos ocorre em análises bem-sucedidas com janela de 14 dias.

O processamento depende de o servidor e a conexão estarem disponíveis. Há novas tentativas em caso de falha. Intervalos acima de 500 mensagens ou 90 mil caracteres de contexto, incluindo tarefas e membros, interrompem a análise e exigem revisão técnica. A conta e o grupo reais só poderão ser verificados após o pareamento pelo titular.

## iPhone e iPad a partir da compilação 26

Abra a lista de salas e toque em WhatsApp IA. A integração usa a mesma conta autorizada, sessão e vínculo da Web. Se o servidor solicitar, saia e entre novamente com e-mail e senha.

Se o WhatsApp está no próprio iPhone, gere o QR no Chatask Web em outra tela. Leia o código com o WhatsApp do iPhone e toque em Atualizar no Chatask do iPhone. Se já houver vínculo, vá direto ao resumo. Não desconecte para trocar de tela, pois desconectar remove os relatórios e as sugestões.

Para testar, confira as abas Novas tarefas, Kanban e Decisões. Só aprove após revisar o conteúdo e o responsável. O aplicativo requer internet.
