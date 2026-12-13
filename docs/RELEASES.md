# Release Web, iOS e Android

Este guia descreve como atualizar cada versão do Chatask sem misturar arquivos antigos.

## Antes de Começar

Em um computador novo, clone o repositório oficial:

```bash
git clone https://github.com/lookciano/Chataskweb.git
cd Chataskweb
pnpm install
```

Se já tiver uma cópia local, entre nela, execute `git pull origin main` e depois `pnpm install`.

Valide:

```bash
pnpm check
pnpm build
```

## Web/API

A Web e a API são publicadas pelo Render a partir da branch `main`.

Passos:

```bash
pnpm check
pnpm build
git status
git add .
git commit -m "descrição da alteração"
git push origin main
```

Depois do push:

1. Aguarde o deploy automático no Render
2. Abra https://chataskweb.onrender.com
3. Teste login, salas, mensagens e tarefas

## iOS

O iOS usa o mesmo app React, sincronizado via Capacitor.

O código-fonte do projeto Xcode, os ícones e as configurações estão neste repositório. O IPA, archives, certificados e perfis de assinatura são gerados ou obtidos em cada Mac e não devem ser commitados. Para enviar uma atualização, entre no Xcode com a conta Apple Developer da equipe `PGKDKS7ZG8`.

Passos:

```bash
pnpm ios:sync
pnpm ios:open
```

No Xcode:

1. Selecione o target `App`
2. Confirme o identificador `com.lookciano.chattask`, a equipe `PGKDKS7ZG8` e a versão do app
3. Antes de cada envio, aumente `CURRENT_PROJECT_VERSION` nas configurações Debug e Release de `ios/App/App.xcodeproj/project.pbxproj`. O último número versionado neste repositório é `22`
4. Faça `Product > Clean Build Folder` e rode no iPhone para teste
5. Para enviar ao TestFlight, use `Product > Archive` e distribua pelo App Store Connect
6. No App Store Connect, aguarde o processamento e associe a compilação ao grupo de testers desejado

O `Info.plist` declara `ITSAppUsesNonExemptEncryption` como `false` para o uso atual de HTTPS pelo cliente iOS. Reavalie essa declaração se adicionar criptografia própria ou bibliotecas de criptografia ao app.

Quando testar login no iPhone:

- Se o login falhar sem mensagem, confira se o backend do Render terminou o deploy
- No console do Xcode, filtre por `ChatTask API`
- Apague o app do iPhone quando quiser limpar sessão antiga

## Android

O Android usa o mesmo app React, sincronizado via Capacitor.

Debug:

```bash
pnpm android:debug
```

Release:

```bash
pnpm android:release
```

Antes do release, confirme que os arquivos locais de assinatura existem e não estão commitados:

- keystore `.jks` ou `.keystore`
- `google-services.json`
- `android/local.properties`

## Quando Mudar Autenticação

Sempre faça os três testes:

1. Login Web em https://chataskweb.onrender.com
2. Login iOS instalado pelo Xcode
3. Login Android debug ou release interno

O iOS e Android usam token salvo em `localStorage` e enviado como `Authorization: Bearer ...`, além do cookie web.

## Quando Mudar Backend

O app mobile chama:

```text
https://chataskweb.onrender.com/api/trpc
```

Então:

1. Faça push para `main`
2. Aguarde deploy do Render
3. Só depois teste o app instalado no telefone

## Comandos de Recuperação

Ver status:

```bash
git status --short --branch
```

Ver remoto correto:

```bash
git remote -v
```

Limpar build mobile:

```bash
pnpm ios:sync
pnpm android:sync
```

