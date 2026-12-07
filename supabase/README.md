# Configuração Supabase — Fleet Moto

## Estado do projeto ligado

O projeto `fleetmoto` (`fexmmgpcafttzdigptys`) está ligado em `supabase-config.js`. A migração `fleet_moto_initial_schema` já foi aplicada, as tabelas `public` têm RLS ativa e a função `admin-users` está publicada com validação JWT.

## Preparar a base de dados

1. Cria ou seleciona o projeto Supabase.
2. Neste projeto, a migração já foi aplicada. Noutro projeto, executa `migrations/202611230001_fleet_moto.sql` no SQL Editor ou aplica-a com a Supabase CLI.
3. Desativa o registo público em **Authentication → Settings → User Signups**. Contas novas ficam inativas até um administrador as ativar.
4. Cria a primeira conta em **Authentication → Users** e confirma o email no painel.
5. Promove e ativa essa conta como administradora uma única vez, substituindo o email pelo email exato da conta:

   ```sql
   update public.profiles p
   set role = 'administrator', active = true
   from auth.users u
   where p.user_id = u.id
     and lower(u.email) = lower('admin@example.com');
   ```

6. Configura `supabase-config.js` com o URL do projeto e apenas a chave pública `anon`/publishable. Nunca coloques a chave `service_role` nesse ficheiro.

## Iniciar sessão

Abre a aplicação através de um servidor local (por exemplo, a extensão Live Server do VS Code), em vez de abrir o HTML diretamente como `file://`. Copia o URL do projeto e a chave pública para `supabase-config.js`, guarda o ficheiro e recarrega a página.

Inicia sessão com o email e a palavra-passe definidos em **Authentication → Users**. A conta tem de ter um perfil ativo em `public.profiles`. A primeira conta só poderá iniciar sessão depois de a migração estar aplicada e de o perfil ter sido promovido a administrador no passo anterior. Não existe registo público na página de login; contas adicionais são criadas pelo administrador ou pelo painel Supabase.

Se o botão **Entrar** continuar desativado, confirma que o URL e a chave foram substituídos pelos valores reais do projeto e que o browser carregou novamente `supabase-config.js`.

## Gestão de utilizadores

`functions/admin-users` já está publicada neste projeto como Supabase Edge Function. A função valida a sessão e o perfil administrador antes de usar a API Admin do Supabase. O runtime deve disponibilizar `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`; a chave `service_role` só pode existir como segredo no ambiente da função.

Depois da migração, a aplicação permite gerir utilizadores e perfis, clientes, lojas, frotas, motociclos, ocorrências, oficinas móveis, rondas e intervenções. As políticas RLS da migração protegem as tabelas contra sessões não autenticadas e contas desativadas.

RF27–RF34 e requisitos não funcionais não foram definidos nesta etapa.
