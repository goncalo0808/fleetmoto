import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
};

function respond(status: number, payload: Record<string, unknown>) {
    return new Response(JSON.stringify(payload), { status, headers: corsHeaders });
}

Deno.serve(async request => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (request.method !== 'POST') return respond(405, { error: 'Método não permitido.' });

    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !anonKey || !serviceRoleKey) {
        return respond(500, { error: 'A função não está configurada com as credenciais Supabase necessárias.' });
    }

    const authorization = request.headers.get('Authorization');
    if (!authorization) return respond(401, { error: 'Autenticação obrigatória.' });

    const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return respond(401, { error: 'Sessão inválida ou expirada.' });

    const { data: callerProfile, error: callerError } = await userClient
        .from('profiles')
        .select('role, active')
        .eq('user_id', userData.user.id)
        .maybeSingle();
    if (callerError) return respond(500, { error: `Não foi possível validar o perfil: ${callerError.message}` });
    if (!callerProfile?.active || callerProfile.role !== 'administrator') {
        return respond(403, { error: 'Apenas administradores ativos podem gerir contas.' });
    }

    let body: Record<string, unknown>;
    try {
        const parsed = await request.json();
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return respond(400, { error: 'O pedido tem de ser um objeto JSON.' });
        }
        body = parsed as Record<string, unknown>;
    } catch {
        return respond(400, { error: 'O corpo do pedido não contém JSON válido.' });
    }

    const admin = createClient(url, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false }
    });
    const action = body.action;

    if (action === 'list') {
        const [{ data: authData, error: authError }, { data: profiles, error: profilesError }] = await Promise.all([
            admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
            admin.from('profiles').select('user_id, full_name, role, active, phone')
        ]);
        if (authError) return respond(500, { error: `Não foi possível consultar contas: ${authError.message}` });
        if (profilesError) return respond(500, { error: `Não foi possível consultar perfis: ${profilesError.message}` });
        const profileById = new Map((profiles || []).map(profile => [profile.user_id, profile]));
        const users = authData.users.map(user => ({
            user_id: user.id,
            email: user.email || '',
            ...(profileById.get(user.id) || {
                full_name: user.user_metadata?.full_name || '',
                role: 'technician',
                active: false,
                phone: null
            })
        }));
        return respond(200, { users });
    }

    if (action === 'create') {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
        const role = body.role;
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || fullName.length < 2) {
            return respond(400, { error: 'Indica um nome, email válido e palavra-passe com pelo menos 8 caracteres.' });
        }
        if (role !== 'administrator' && role !== 'technician') {
            return respond(400, { error: 'Perfil de acesso inválido.' });
        }

        const { data, error } = await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName }
        });
        if (error) return respond(400, { error: `Não foi possível criar a conta: ${error.message}` });

        const { error: profileError } = await admin.from('profiles')
            .update({ full_name: fullName, role, active: true })
            .eq('user_id', data.user.id);
        if (profileError) {
            const { error: rollbackError } = await admin.auth.admin.deleteUser(data.user.id);
            const message = rollbackError
                ? `A conta Auth foi criada, mas o perfil não foi guardado (${profileError.message}); a remoção de compensação também falhou (${rollbackError.message}).`
                : `Não foi possível guardar o perfil; a conta criada foi removida: ${profileError.message}`;
            return respond(500, { error: message });
        }
        return respond(201, { user_id: data.user.id });
    }

    if (action === 'update') {
        const userId = typeof body.user_id === 'string' ? body.user_id : '';
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
        const role = body.role;
        const active = body.active;
        const password = typeof body.password === 'string' ? body.password : '';
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
            return respond(400, { error: 'Identificador de utilizador inválido.' });
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2
            || (role !== 'administrator' && role !== 'technician')
            || typeof active !== 'boolean'
            || (password !== '' && password.length < 8)) {
            return respond(400, { error: 'Os dados da conta são inválidos. A palavra-passe, se alterada, deve ter pelo menos 8 caracteres.' });
        }
        if (userId === userData.user.id && !active) {
            return respond(400, { error: 'Não podes desativar a tua própria conta.' });
        }

        const { data: target, error: targetError } = await admin.from('profiles')
            .select('role, active')
            .eq('user_id', userId)
            .maybeSingle();
        if (targetError) return respond(500, { error: `Não foi possível consultar a conta: ${targetError.message}` });
        if (!target) return respond(404, { error: 'A conta não foi encontrada.' });

        if (target.role === 'administrator' && target.active && (role !== 'administrator' || !active)) {
            const { count, error: countError } = await admin.from('profiles')
                .select('user_id', { count: 'exact', head: true })
                .eq('role', 'administrator')
                .eq('active', true);
            if (countError) return respond(500, { error: `Não foi possível validar administradores ativos: ${countError.message}` });
            if ((count || 0) <= 1) return respond(409, { error: 'Não é possível remover o último administrador ativo.' });
        }

        const authChanges: { email: string; ban_duration: string; password?: string } = {
            email,
            ban_duration: active ? 'none' : '876000h'
        };
        if (password) authChanges.password = password;
        const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, authChanges);
        if (authUpdateError) return respond(400, { error: `Não foi possível atualizar a autenticação: ${authUpdateError.message}` });

        const { error: profileUpdateError } = await admin.from('profiles')
            .update({ full_name: fullName, role, active })
            .eq('user_id', userId);
        if (profileUpdateError) {
            return respond(500, { error: `A autenticação foi atualizada, mas o perfil não foi atualizado: ${profileUpdateError.message}` });
        }
        return respond(200, { user_id: userId });
    }

    if (action === 'deactivate') {
        const userId = typeof body.user_id === 'string' ? body.user_id : '';
        if (!userId) return respond(400, { error: 'Identificador de utilizador obrigatório.' });
        if (userId === userData.user.id) return respond(400, { error: 'Não podes desativar a tua própria conta.' });
        const { data: target, error: targetError } = await admin.from('profiles')
            .select('role, active')
            .eq('user_id', userId)
            .maybeSingle();
        if (targetError) return respond(500, { error: `Não foi possível consultar a conta: ${targetError.message}` });
        if (!target) return respond(404, { error: 'A conta não foi encontrada.' });
        if (target.role === 'administrator' && target.active) {
            const { count, error: countError } = await admin.from('profiles')
                .select('user_id', { count: 'exact', head: true })
                .eq('role', 'administrator')
                .eq('active', true);
            if (countError) return respond(500, { error: `Não foi possível validar administradores ativos: ${countError.message}` });
            if ((count || 0) <= 1) return respond(409, { error: 'Não é possível desativar o último administrador ativo.' });
        }
        const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
        if (authUpdateError) return respond(400, { error: `Não foi possível desativar a autenticação: ${authUpdateError.message}` });
        const { error: profileUpdateError } = await admin.from('profiles')
            .update({ active: false })
            .eq('user_id', userId);
        if (profileUpdateError) {
            return respond(500, { error: `A autenticação foi bloqueada, mas o perfil não foi atualizado: ${profileUpdateError.message}` });
        }
        return respond(200, { user_id: userId });
    }

    return respond(400, { error: 'Ação inválida.' });
});
