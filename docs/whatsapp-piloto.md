# WhatsApp IA • piloto Web

Uma conta do Chatask administra uma sessão exclusiva do WAHA e escolhe uma sala administrada e um grupo. A tela /whatsapp oferece a ativação uma única vez. Abra em computador para ler o QR usando outro aparelho. No navegador móvel, entre com a mesma conta para revisar o vínculo e as sugestões. A aba aparece após ativar. Não é preciso enviar senha ou QR ao suporte.

## Operação e privacidade

O WAHA acessa a conta como dispositivo vinculado. É um serviço não oficial, sujeito a falhas e restrição da conta. Prefira um número de teste. A seleção restringe o que o Chatask pede, não o acesso do dispositivo vinculado à conta. Não conecte se não puder autorizar esse acesso. Informe os participantes e avalie a base legal e o processamento externo antes de confirmar. O grupo não recebe mensagens do piloto.

O servidor usa a IA configurada via OpenRouter. A análise é iniciada às 19h05 de Brasília, com texto disponível até as 19h exclusivas, começando após a confirmação do vínculo. Mac, Docker e conector precisam estar disponíveis. Quando falha, o próximo ciclo tenta de novo após cinco minutos. O histórico disponível no WhatsApp Web pode ser incompleto. O piloto não transcreve áudio nem processa anexos. Máximo de 500 mensagens por intervalo e 90 mil caracteres de contexto incluindo membros e tarefas. Volumes acima disso interrompem a análise para evitar resumos parciais. O prazo de retenção é contado nas análises bem-sucedidas. Desconectar remove os relatórios e sugestões daquele vínculo, mantendo as tarefas aprovadas. Se o Mac ficar inacessível, remova o aparelho vinculado diretamente no WhatsApp.

Confirme os nomes e os trechos antes de aprovar. A IA pode errar, principalmente com homônimos e apelidos. Não há associação automática permanente de números de telefone. A aprovação e a criação ou atualização são gravadas na mesma transação. As decisões ficam no relatório. Status intermediários entram no histórico e conclusões usam a data de conclusão convencional do Chatask.

## Infraestrutura

Use somente uma instância de backend e um conector. Em produção configurar WA_RELAY_SHA256 e WA_ACTIVATE_SHA256 com os resumos SHA-256 hexadecimais de duas chaves aleatórias independentes. O código de ativação tem 48 caracteres hexadecimais. O serviço mantém as tabelas adicionais waActivation, waPilot e waDaily. Para desabilitar, retirar as duas variáveis e reimplantar. Não remover tabelas para desativar.

No Mac, WAHA Core WEBJS no endereço de loopback 127.0.0.1:14327, com X-Api-Key e volume privado. Executar scripts/wa-mac.mjs com Node 22 e variáveis locais WAHA_API_KEY e WA_BRIDGE_KEY em arquivo protegido. Não versionar segredos. O cliente faz requisições de saída por HTTPS e não oferece encaminhamento genérico. O servidor só recebe a identificação dos grupos, estado da sessão, QR transitório e textos filtrados nas consultas previstas. O conector não tem operação de envio de mensagens. Para testes em uma única máquina há a opção de usar WA_OWNER, WAHA_URL e WAHA_API_KEY no servidor, sem configurar o relay.

Testado com TiDB isolado, QR real sem pareamento e serviços simulados para grupo e IA. Validar com mensagens autorizadas e conferir o primeiro fechamento antes de ampliar.
