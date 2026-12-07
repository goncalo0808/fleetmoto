const config = window.FLEETMOTO_SUPABASE_CONFIG || {};
function getSupabaseConfigError() {
    if (typeof config.url !== 'string' || typeof config.anonKey !== 'string'
        || !config.url.trim() || !config.anonKey.trim()
        || config.url.includes('YOUR-') || config.anonKey.includes('YOUR_')) {
        return 'Configura o URL do projeto e a chave pública anon/publishable em supabase-config.js.';
    }

    try {
        const projectUrl = new URL(config.url);
        const secureProtocol = projectUrl.protocol === 'https:'
            || (projectUrl.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(projectUrl.hostname));
        if (!secureProtocol || !projectUrl.hostname || projectUrl.username || projectUrl.password) {
            return 'O URL do Supabase é inválido. Usa o URL HTTPS apresentado nas definições do projeto.';
        }
    } catch {
        return 'O URL do Supabase é inválido. Confirma o valor em supabase-config.js.';
    }
    return '';
}

let supabase = null;
const modal = window.bootstrap ? new bootstrap.Modal(document.querySelector('#record-modal')) : null;

const modules = {
    dashboard: { label: 'Indicadores', special: 'dashboard', columns: [], fields: [] },
    clients: {
        label: 'Clientes', table: 'clients', columns: ['name', 'tax_id', 'contact_name', 'email', 'phone'],
        fields: [
            { name: 'name', label: 'Nome', required: true },
            { name: 'tax_id', label: 'NIF' },
            { name: 'contact_name', label: 'Pessoa de contacto' },
            { name: 'email', label: 'Email', type: 'email' },
            { name: 'phone', label: 'Telefone', type: 'tel' }
        ]
    },
    stores: {
        label: 'Lojas', table: 'stores', columns: ['client_id', 'name', 'city', 'contact_name', 'email', 'phone'],
        fields: [
            { name: 'client_id', label: 'Cliente', relation: 'clients', required: true },
            { name: 'name', label: 'Nome', required: true },
            { name: 'address', label: 'Morada' },
            { name: 'city', label: 'Localidade' },
            { name: 'contact_name', label: 'Pessoa de contacto' },
            { name: 'email', label: 'Email', type: 'email' },
            { name: 'phone', label: 'Telefone', type: 'tel' }
        ]
    },
    fleets: {
        label: 'Frotas', table: 'fleets', columns: ['name', 'code', 'client_id', 'store_id', 'active'],
        fields: [
            { name: 'client_id', label: 'Cliente', relation: 'clients', required: true },
            { name: 'store_id', label: 'Loja', relation: 'stores' },
            { name: 'name', label: 'Nome da frota', required: true },
            { name: 'code', label: 'Código' },
            { name: 'active', label: 'Ativa', type: 'select', required: true, options: ['true', 'false'] }
        ]
    },
    motorcycles: {
        label: 'Motociclos', table: 'motorcycles', columns: ['plate_number', 'brand', 'model', 'status', 'fleet_id', 'contact_name', 'contact_email', 'contact_phone'],
        fields: [
            { name: 'fleet_id', label: 'Frota', relation: 'fleets', required: true },
            { name: 'plate_number', label: 'Matrícula', required: true },
            { name: 'vin', label: 'Número de quadro' },
            { name: 'brand', label: 'Marca' },
            { name: 'model', label: 'Modelo' },
            { name: 'model_year', label: 'Ano', type: 'number' },
            { name: 'status', label: 'Estado', type: 'select', required: true, options: ['active', 'maintenance', 'inactive'] },
            { name: 'contact_name', label: 'Pessoa de contacto' },
            { name: 'contact_email', label: 'Email de contacto', type: 'email' },
            { name: 'contact_phone', label: 'Telefone de contacto', type: 'tel' }
        ]
    },
    occurrences: {
        label: 'Ocorrências', table: 'occurrences', columns: ['title', 'motorcycle_id', 'severity', 'status', 'reported_at', 'latitude', 'longitude', 'distance_km'],
        searchColumns: ['title', 'description', 'motorcycle_id', 'severity', 'status', 'reported_at', 'latitude', 'longitude'],
        fields: [
            { name: 'motorcycle_id', label: 'Motociclo', relation: 'motorcycles', required: true },
            { name: 'title', label: 'Título', required: true },
            { name: 'description', label: 'Descrição', type: 'textarea' },
            { name: 'severity', label: 'Gravidade', type: 'select', required: true, options: ['low', 'medium', 'high', 'critical'] },
            { name: 'status', label: 'Estado', type: 'select', required: true, options: ['open', 'in_progress', 'resolved', 'cancelled'] },
            { name: 'latitude', label: 'Latitude', type: 'number', step: 'any' },
            { name: 'longitude', label: 'Longitude', type: 'number', step: 'any' }
        ]
    },
    technical_teams: {
        label: 'Equipas', table: 'technical_teams', columns: ['name'],
        fields: [{ name: 'name', label: 'Nome da equipa', required: true }]
    },
    team_members: {
        label: 'Membros das equipas', table: 'team_members', key: ['team_id', 'user_id'], columns: ['team_id', 'user_id'],
        fields: [
            { name: 'team_id', label: 'Equipa', relation: 'technical_teams', required: true },
            { name: 'user_id', label: 'Técnico', relation: 'profiles', required: true }
        ]
    },
    mobile_workshops: {
        label: 'Oficinas móveis', table: 'mobile_workshops', columns: ['name', 'vehicle_plate', 'active', 'availability_status'],
        fields: [
            { name: 'name', label: 'Nome', required: true },
            { name: 'vehicle_plate', label: 'Matrícula da viatura' },
            { name: 'active', label: 'Ativa', type: 'select', required: true, options: ['true', 'false'] },
            { name: 'availability_status', label: 'Disponibilidade', type: 'select', required: true, options: ['available', 'assigned', 'maintenance', 'inactive'] },
            { name: 'notes', label: 'Notas', type: 'textarea' }
        ]
    },
    rounds: {
        label: 'Rondas', table: 'rounds', columns: ['planned_date', 'team_id', 'mobile_workshop_id', 'status'],
        fields: [
            { name: 'planned_date', label: 'Data planeada', type: 'date', required: true },
            { name: 'team_id', label: 'Equipa', relation: 'technical_teams' },
            { name: 'mobile_workshop_id', label: 'Oficina móvel', relation: 'mobile_workshops' },
            { name: 'status', label: 'Estado', type: 'select', required: true, options: ['planned', 'in_progress', 'completed', 'cancelled'] },
            { name: 'notes', label: 'Notas', type: 'textarea' }
        ]
    },
    round_stops: {
        label: 'Paragens das rondas', table: 'round_stops', columns: ['round_id', 'stop_order', 'motorcycle_id', 'occurrence_id'],
        fields: [
            { name: 'round_id', label: 'Ronda', relation: 'rounds', required: true },
            { name: 'stop_order', label: 'Ordem', type: 'number', required: true },
            { name: 'motorcycle_id', label: 'Motociclo', relation: 'motorcycles', required: true },
            { name: 'occurrence_id', label: 'Ocorrência', relation: 'occurrences' },
            { name: 'notes', label: 'Notas', type: 'textarea' }
        ]
    },
    interventions: {
        label: 'Intervenções', table: 'interventions', columns: ['motorcycle_id', 'occurrence_id', 'status', 'description', 'started_at', 'ended_at', 'assigned_to', 'performed_by'],
        fields: [
            { name: 'motorcycle_id', label: 'Motociclo', relation: 'motorcycles', required: true },
            { name: 'occurrence_id', label: 'Ocorrência', relation: 'occurrences', required: true },
            { name: 'assigned_to', label: 'Atribuída a', relation: 'profiles' },
            { name: 'performed_by', label: 'Executada por', relation: 'profiles' },
            { name: 'status', label: 'Estado', type: 'select', required: true, options: ['in_progress', 'completed', 'cancelled'] },
            { name: 'description', label: 'Descrição', type: 'textarea', required: true },
            { name: 'technical_notes', label: 'Informação técnica', type: 'textarea' },
            { name: 'parts_used', label: 'Peças utilizadas', type: 'textarea' },
            { name: 'started_at', label: 'Início', type: 'datetime-local', required: true },
            { name: 'ended_at', label: 'Fim', type: 'datetime-local' }
        ]
    },
    users: {
        label: 'Utilizadores', special: 'users', columns: ['email', 'full_name', 'role', 'active'],
        fields: [
            { name: 'email', label: 'Email', type: 'email', required: true },
            { name: 'password', label: 'Palavra-passe inicial / nova palavra-passe', type: 'password', required: true },
            { name: 'password_confirmation', label: 'Confirmar palavra-passe', type: 'password', required: true },
            { name: 'full_name', label: 'Nome completo', required: true },
            { name: 'role', label: 'Perfil', type: 'select', required: true, options: ['administrator', 'technician'] },
            { name: 'active', label: 'Ativa', type: 'select', required: true, options: ['true', 'false'] }
        ]
    },
    profile: { label: 'Os meus dados', special: 'profile', columns: [], fields: [] }
};

const relationConfig = {
    clients: { key: 'id', label: 'name' },
    stores: { key: 'id', label: 'name' },
    fleets: { key: 'id', label: 'name' },
    motorcycles: { key: 'id', label: 'plate_number' },
    occurrences: { key: 'id', label: 'title' },
    technical_teams: { key: 'id', label: 'name' },
    mobile_workshops: { key: 'id', label: 'name' },
    rounds: { key: 'id', label: 'planned_date' },
    profiles: { table: 'profile_directory', key: 'user_id', label: 'full_name' }
};

const translations = {
    active: 'Ativo', inactive: 'Inativo', maintenance: 'Em manutenção',
    open: 'Aberta', in_progress: 'Em curso', resolved: 'Resolvida', cancelled: 'Cancelada',
    low: 'Baixa', medium: 'Média', high: 'Alta', critical: 'Crítica',
    planned: 'Planeada', completed: 'Concluída', true: 'Sim', false: 'Não',
    available: 'Disponível', assigned: 'Atribuída',
    administrator: 'Administrador', technician: 'Técnico'
};

const columnRelations = {
    client_id: 'clients', store_id: 'stores', fleet_id: 'fleets',
    motorcycle_id: 'motorcycles', occurrence_id: 'occurrences',
    team_id: 'technical_teams', round_id: 'rounds', user_id: 'profiles',
    assigned_to: 'profiles', performed_by: 'profiles'
};

let activeModule = 'dashboard';
let rows = [];
let editingRecord = null;
let currentUser = null;
let currentProfile = null;
let relationLabels = {};
const authView = document.querySelector('#auth-view');
const appView = document.querySelector('#app-view');
const authMessage = document.querySelector('#auth-message');
const appMessage = document.querySelector('#app-message');
const tableBody = document.querySelector('#table-body');
const emptyState = document.querySelector('#empty-state');
const historyModal = window.bootstrap ? new bootstrap.Modal(document.querySelector('#history-modal')) : null;

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function showMessage(element, message, type = 'danger') {
    element.textContent = message;
    element.className = `alert alert-${type}`;
}

function clearMessage(element) {
    element.textContent = '';
    element.className = 'alert d-none';
}

function labelFor(value) {
    return translations[value] || value || '—';
}

function displayValue(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
    if (typeof value === 'string' && translations[value]) return translations[value];
    return String(value);
}

function recordKey(record, module) {
    const keys = module.key || ['id'];
    return keys.map(key => record[key]).join('|');
}

function applyRecordFilter(record, module) {
    const keys = module.key || ['id'];
    return keys.reduce((query, key) => query.eq(key, record[key]), supabase.from(module.table));
}

async function invokeAdminUsers(body) {
    const result = await supabase.functions.invoke('admin-users', { body });
    if (!result.error) return result;
    let message = result.error.message;
    if (result.error.context?.clone) {
        try {
            const details = await result.error.context.clone().json();
            if (details.error) message = details.error;
        } catch {
            message = result.error.message;
        }
    }
    return { data: result.data, error: { message } };
}

async function showApplication(user) {
    if (currentUser?.id === user.id && !appView.classList.contains('d-none')) return;
    const { data: profile, error } = await supabase.from('profiles')
        .select('full_name, role, active, phone')
        .eq('user_id', user.id)
        .maybeSingle();
    if (error || !profile?.active) {
        showLogin();
        await supabase.auth.signOut();
        showMessage(authMessage, error?.message || 'Esta conta está desativada. Contacta um administrador.');
        return;
    }

    currentUser = user;
    currentProfile = profile;
    authView.classList.add('d-none');
    appView.classList.remove('d-none');
    const accountName = profile.full_name || user.email || '';
    const accountRole = profile.role ? labelFor(profile.role) : '';
    document.querySelector('#account-label').textContent = accountRole ? `${accountName} · ${accountRole}` : accountName;
    buildNavigation();
    await loadModule(activeModule);
}

function showLogin() {
    currentUser = null;
    currentProfile = null;
    appView.classList.add('d-none');
    authView.classList.remove('d-none');
}

function buildNavigation() {
    const nav = document.querySelector('#module-nav');
    const mobileSelect = document.querySelector('#module-select');
    nav.innerHTML = '';
    mobileSelect.innerHTML = '';
    Object.entries(modules).filter(([, module]) =>
        module.special !== 'users' || currentProfile?.role === 'administrator'
    ).forEach(([key, module]) => {
        const button = document.createElement('button');
        button.className = `module-button${key === activeModule ? ' active' : ''}`;
        button.type = 'button';
        button.textContent = module.label;
        button.addEventListener('click', () => loadModule(key));
        nav.append(button);

        const option = document.createElement('option');
        option.value = key;
        option.textContent = module.label;
        option.selected = key === activeModule;
        mobileSelect.append(option);
    });
}

function renderRows(query = '') {
    const module = modules[activeModule];
    const normalizedQuery = query.trim().toLocaleLowerCase('pt-PT');
    const statusColumn = module.fields.find(field => field.name === 'status' || field.name === 'availability_status');
    const selectedStatus = statusColumn ? document.querySelector('#table-status-filter').value : '';
    const filteredRows = rows.map((record, index) => ({ record, index })).filter(({ record }) => {
        const searchableValues = (module.searchColumns || module.columns).map(column => record[column]);
        Object.entries(relationLabels).forEach(([column, labels]) => searchableValues.push(labels[String(record[column])]));
        const textMatches = !normalizedQuery || searchableValues.some(value =>
            String(value ?? '').toLocaleLowerCase('pt-PT').includes(normalizedQuery)
        );
        return textMatches && (!selectedStatus || String(record[statusColumn?.name] ?? '') === selectedStatus);
    });

    document.querySelector('#table-head').innerHTML = `<tr>${module.columns.map(column => `<th scope="col">${escapeHTML(column.replaceAll('_', ' '))}</th>`).join('')}<th scope="col"><span class="visually-hidden">Ações</span></th></tr>`;
    tableBody.innerHTML = filteredRows.map(({ record, index }) => {
        const cells = module.columns.map(column => {
            const relatedLabel = relationLabels[column]?.[String(record[column])];
            const value = column === 'distance_km' && Number.isFinite(Number(record[column]))
                ? `${Number(record[column]).toFixed(1)} km`
                : relatedLabel || displayValue(record[column]);
            return `<td>${escapeHTML(value)}</td>`;
        }).join('');
        const editButton = `<button class="btn btn-sm btn-outline-secondary" type="button" data-action="edit" data-index="${index}" aria-label="Editar registo">Editar</button>`;
        const historyButton = activeModule === 'motorcycles'
            ? ` <button class="btn btn-sm btn-outline-secondary" type="button" data-action="history" data-index="${index}">Histórico</button>`
            : '';
        const latitude = Number(record.latitude);
        const longitude = Number(record.longitude);
        const mapButton = activeModule === 'occurrences'
            && record.latitude !== null && record.latitude !== undefined && record.latitude !== ''
            && record.longitude !== null && record.longitude !== undefined && record.longitude !== ''
            && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
            && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
            ? ` <a class="btn btn-sm btn-outline-secondary" href="https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}" target="_blank" rel="noopener noreferrer">Mapa</a>`
            : '';
        const deactivateButton = activeModule === 'users' && record.active
            ? ` <button class="btn btn-sm btn-outline-danger" type="button" data-action="deactivate" data-index="${index}">Desativar</button>`
            : '';
        const deleteButton = module.special === 'users'
            ? deactivateButton
            : ` <button class="btn btn-sm btn-outline-danger" type="button" data-action="delete" data-index="${index}" aria-label="Apagar registo">Apagar</button>`;
        return `<tr>${cells}<td class="text-nowrap text-end">${editButton}${historyButton}${mapButton}${deleteButton}</td></tr>`;
    }).join('');
    const hasFilters = normalizedQuery || selectedStatus || (activeModule === 'occurrences' && document.querySelector('#table-fleet-filter').value);
    emptyState.textContent = filteredRows.length ? '' : (hasFilters ? 'Não foram encontrados registos para estes critérios.' : 'Ainda não existem registos neste módulo.');
    emptyState.classList.toggle('d-none', filteredRows.length > 0);
}

function updateModuleControls(module) {
    const special = Boolean(module.special);
    const statusFilter = document.querySelector('#table-status-filter');
    const statusField = module.fields.find(field => field.name === 'status' || field.name === 'availability_status');
    statusFilter.innerHTML = '<option value="">Todos os estados</option>';
    statusFilter.classList.toggle('d-none', special || !statusField);
    if (statusField) statusField.options.forEach(value => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = labelFor(value);
        statusFilter.append(option);
    });
    statusFilter.value = '';
    document.querySelector('#table-fleet-filter').classList.toggle('d-none', special || activeModule !== 'occurrences');
    document.querySelector('#nearby-controls').classList.toggle('d-none', special || activeModule !== 'occurrences');
    document.querySelector('#record-actions').classList.toggle('d-none', special && module.special !== 'users');
    document.querySelector('#table-search').classList.toggle('d-none', module.special === 'dashboard' || module.special === 'profile');
    document.querySelector('#add-record').classList.toggle('d-none', special === 'dashboard' || special === 'profile');
    document.querySelector('.data-panel').classList.toggle('d-none', special === 'dashboard' || special === 'profile');
    document.querySelector('#dashboard-panel').classList.toggle('d-none', module.special !== 'dashboard');
    document.querySelector('#profile-panel').classList.toggle('d-none', module.special !== 'profile');
}

async function loadRelationLabels(module, records) {
    relationLabels = {};
    for (const [column, relationName] of Object.entries(columnRelations)) {
        if (!module.columns.includes(column)) continue;
        const relation = relationConfig[relationName];
        const ids = [...new Set(records.map(record => record[column]).filter(Boolean))];
        if (!ids.length) continue;
        const { data, error } = await supabase.from(relation.table || relationName)
            .select(`${relation.key}, ${relation.label}`)
            .in(relation.key, ids);
        if (error) throw new Error(`Não foi possível carregar nomes relacionados: ${error.message}`);
        relationLabels[column] = Object.fromEntries((data || []).map(item => [String(item[relation.key]), item[relation.label]]));
    }
}

async function loadDashboard() {
    const metrics = [
        ['Frotas ativas', supabase.from('fleets').select('id', { count: 'exact', head: true }).eq('active', true)],
        ['Motociclos ativos', supabase.from('motorcycles').select('id', { count: 'exact', head: true }).eq('status', 'active')],
        ['Em manutenção', supabase.from('motorcycles').select('id', { count: 'exact', head: true }).eq('status', 'maintenance')],
        ['Ocorrências abertas', supabase.from('occurrences').select('id', { count: 'exact', head: true }).eq('status', 'open')],
        ['Intervenções concluídas', supabase.from('interventions').select('id', { count: 'exact', head: true }).eq('status', 'completed')]
    ];
    const results = await Promise.all(metrics.map(([, query]) => query));
    const failed = results.find(result => result.error);
    if (failed?.error) {
        showMessage(appMessage, `Não foi possível calcular os indicadores: ${failed.error.message}`);
        return;
    }
    document.querySelector('#dashboard-metrics').innerHTML = metrics.map(([label], index) =>
        `<div class="col-6 col-lg"><article class="metric-card"><div class="metric-value">${results[index].count ?? 0}</div><div class="metric-label">${escapeHTML(label)}</div></article></div>`
    ).join('');
}

async function loadOwnProfile() {
    const { data, error } = await supabase.from('profiles')
        .select('full_name, phone')
        .eq('user_id', currentUser.id)
        .single();
    if (error) {
        showMessage(appMessage, `Não foi possível consultar os teus dados: ${error.message}`);
        return;
    }
    currentProfile = { ...currentProfile, ...data };
    document.querySelector('#profile-full-name').value = data.full_name || '';
    document.querySelector('#profile-phone').value = data.phone || '';
    document.querySelector('#profile-email').value = currentUser.email || '';
}

async function loadModule(key) {
    if (!modules[key]) return;
    activeModule = key;
    const module = modules[key];
    document.querySelector('#module-title').textContent = module.label;
    document.querySelector('#table-search').value = '';
    document.querySelector('#module-select').value = key;
    clearMessage(appMessage);
    updateModuleControls(module);
    if (key === 'occurrences') await loadFleetFilter();
    document.querySelectorAll('.module-button').forEach(button => {
        button.classList.toggle('active', button.textContent === module.label);
    });
    emptyState.textContent = 'A carregar dados…';
    emptyState.classList.remove('d-none');
    tableBody.innerHTML = '';

    if (module.special === 'dashboard') {
        await loadDashboard();
        return;
    }
    if (module.special === 'profile') {
        await loadOwnProfile();
        return;
    }
    let data;
    let error;
    if (module.special === 'users') {
        if (currentProfile?.role !== 'administrator') {
            showMessage(appMessage, 'Só um administrador pode consultar utilizadores.');
            return;
        }
        const result = await invokeAdminUsers({ action: 'list' });
        data = result.data?.users;
        error = result.error;
    } else {
        let query = supabase.from(module.table).select('*')
            .order((module.key || ['id'])[0], { ascending: true })
            .limit(1000);
        const fleetId = module.table === 'occurrences' ? document.querySelector('#table-fleet-filter').value : '';
        if (fleetId) {
            const motorcycles = await supabase.from('motorcycles').select('id').eq('fleet_id', fleetId);
            if (motorcycles.error) {
                showMessage(appMessage, `Não foi possível filtrar por frota: ${motorcycles.error.message}`);
                rows = [];
                renderRows();
                return;
            }
            const motorcycleIds = (motorcycles.data || []).map(item => item.id);
            if (!motorcycleIds.length) {
                rows = [];
                renderRows();
                return;
            }
            query = query.in('motorcycle_id', motorcycleIds);
        }
        ({ data, error } = await query);
    }
    if (error) {
        rows = [];
        renderRows();
        showMessage(appMessage, `Não foi possível consultar ${module.label.toLocaleLowerCase('pt-PT')}: ${error.message}. Confirma as políticas RLS e a função Supabase correspondente.`);
        return;
    }
    rows = data || [];
    try {
        if (!module.special) await loadRelationLabels(module, rows);
    } catch (relationError) {
        showMessage(appMessage, relationError.message);
    }
    renderRows();
}

async function buildFields(record = {}) {
    const module = modules[activeModule];
    const container = document.querySelector('#record-fields');
    container.innerHTML = '';

    for (const field of module.fields) {
        const group = document.createElement('div');
        group.className = 'mb-3';
        const id = `field-${field.name}`;
        const label = document.createElement('label');
        label.className = 'form-label';
        label.htmlFor = id;
        label.textContent = field.label;
        group.append(label);

        let input;
        if (field.relation || field.type === 'select') {
            input = document.createElement('select');
            input.className = 'form-select';
            const emptyOption = document.createElement('option');
            emptyOption.value = '';
            emptyOption.textContent = field.required ? 'Selecione…' : 'Não definido';
            input.append(emptyOption);
            let options = field.options || [];

            if (field.relation) {
                const relation = relationConfig[field.relation];
                const { data, error } = await supabase.from(relation.table || field.relation)
                    .select(`${relation.key}, ${relation.label}`)
                    .order(relation.label)
                    .limit(500);
                if (error) throw new Error(`Não foi possível carregar opções de ${field.label}: ${error.message}`);
                options = (data || []).map(item => ({ value: item[relation.key], label: item[relation.label] || item[relation.key] }));
            }
            options.forEach(option => {
                const item = typeof option === 'object' ? option : { value: option, label: labelFor(option) };
                const optionElement = document.createElement('option');
                optionElement.value = item.value;
                optionElement.textContent = item.label;
                input.append(optionElement);
            });
        } else if (field.type === 'textarea') {
            input = document.createElement('textarea');
            input.className = 'form-control';
            input.rows = 3;
        } else {
            input = document.createElement('input');
            input.className = 'form-control';
            input.type = field.type || 'text';
            if (field.step) input.step = field.step;
        }

        input.id = id;
        input.name = field.name;
        const editingUser = Boolean(record.user_id);
        input.required = Boolean(field.required && !(editingUser && ['password', 'password_confirmation'].includes(field.name)));
        if (field.name === 'password') input.minLength = 8;
        input.value = record[field.name] ?? (field.name === 'active' && !editingUser ? 'true' : '');
        if (field.name === 'active' && !editingUser) input.disabled = true;
        if (field.name === 'password_confirmation' && editingUser) {
            group.hidden = true;
            input.disabled = true;
        }
        if (field.type === 'datetime-local' && input.value) input.value = new Date(input.value).toISOString().slice(0, 16);
        group.append(input);
        container.append(group);
    }

    const password = container.querySelector('[name="password"]');
    const confirmation = container.querySelector('[name="password_confirmation"]');
    if (password && confirmation && !record.user_id) {
        const validateConfirmation = () => {
            confirmation.setCustomValidity(
                confirmation.value && confirmation.value !== password.value
                    ? 'As palavras-passe não coincidem.'
                    : ''
            );
        };
        password.addEventListener('input', validateConfirmation);
        confirmation.addEventListener('input', validateConfirmation);
    }
}

async function openRecordForm(record = null) {
    editingRecord = record;
    document.querySelector('#record-modal-title').textContent = record ? `Editar: ${modules[activeModule].label}` : `Novo registo: ${modules[activeModule].label}`;
    document.querySelector('#save-record').disabled = true;
    try {
        await buildFields(record || {});
        document.querySelector('#save-record').disabled = false;
        modal.show();
    } catch (error) {
        showMessage(appMessage, error.message);
    }
}

async function loadFleetFilter() {
    const filter = document.querySelector('#table-fleet-filter');
    const selected = filter.value;
    const { data, error } = await supabase.from('fleets').select('id, name').order('name').limit(500);
    if (error) {
        showMessage(appMessage, `Não foi possível carregar as frotas para filtrar ocorrências: ${error.message}`);
        return;
    }
    filter.innerHTML = '<option value="">Todas as frotas</option>';
    (data || []).forEach(fleet => {
        const option = document.createElement('option');
        option.value = fleet.id;
        option.textContent = fleet.name;
        filter.append(option);
    });
    filter.value = selected;
}

async function showMotorcycleHistory(motorcycle) {
    document.querySelector('#history-modal-title').textContent = `Intervenções: ${motorcycle.plate_number}`;
    document.querySelector('#history-body').innerHTML = '';
    const empty = document.querySelector('#history-empty');
    empty.textContent = 'A carregar histórico…';
    empty.classList.remove('d-none');
    historyModal.show();

    const { data, error } = await supabase.from('interventions')
        .select('status, description, started_at, ended_at, assigned_to, performed_by')
        .eq('motorcycle_id', motorcycle.id)
        .order('started_at', { ascending: false });
    if (error) {
        empty.textContent = `Não foi possível carregar o histórico: ${error.message}`;
        return;
    }

    const userIds = [...new Set((data || []).flatMap(item => [item.assigned_to, item.performed_by]).filter(Boolean))];
    let names = {};
    if (userIds.length) {
        const profiles = await supabase.from('profile_history_directory')
            .select('user_id, full_name')
            .in('user_id', userIds);
        if (profiles.error) {
            empty.textContent = `Não foi possível carregar os nomes dos técnicos: ${profiles.error.message}`;
            return;
        }
        names = Object.fromEntries((profiles.data || []).map(profile => [profile.user_id, profile.full_name]));
    }
    if (!data?.length) {
        empty.textContent = 'Este motociclo ainda não tem intervenções registadas.';
        return;
    }
    document.querySelector('#history-body').innerHTML = data.map(item => {
        const technicians = [names[item.assigned_to], names[item.performed_by]].filter(Boolean).join(', ') || '—';
        return `<tr><td>${escapeHTML(labelFor(item.status))}</td><td>${escapeHTML(item.description)}</td><td>${escapeHTML(formatDate(item.started_at))}</td><td>${escapeHTML(formatDate(item.ended_at))}</td><td>${escapeHTML(technicians)}</td></tr>`;
    }).join('');
    empty.classList.add('d-none');
}

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('pt-PT');
}

async function searchNearbyOccurrences() {
    const latitudeInput = document.querySelector('#nearby-latitude').value.trim();
    const longitudeInput = document.querySelector('#nearby-longitude').value.trim();
    const radiusInput = document.querySelector('#nearby-radius').value.trim();
    const latitude = Number(latitudeInput);
    const longitude = Number(longitudeInput);
    const radius = Number(radiusInput);
    if (!latitudeInput || !longitudeInput || !radiusInput) {
        showMessage(appMessage, 'Indica latitude, longitude e o raio de pesquisa.');
        return;
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
        || !Number.isFinite(radius) || radius <= 0 || radius > 500) {
        showMessage(appMessage, 'Indica coordenadas válidas e um raio entre 0 e 500 km.');
        return;
    }
    clearMessage(appMessage);
    document.querySelector('#table-fleet-filter').value = '';
    emptyState.textContent = 'A procurar ocorrências…';
    emptyState.classList.remove('d-none');
    const { data, error } = await supabase.rpc('nearby_occurrences', {
        p_latitude: latitude,
        p_longitude: longitude,
        p_radius_km: radius
    });
    if (error) {
        rows = [];
        renderRows();
        showMessage(appMessage, `Não foi possível pesquisar ocorrências próximas: ${error.message}`);
        return;
    }
    rows = data || [];
    relationLabels = {};
    try {
        await loadRelationLabels(modules.occurrences, rows);
    } catch (relationError) {
        showMessage(appMessage, relationError.message);
    }
    renderRows(document.querySelector('#table-search').value);
    if (!rows.length) emptyState.textContent = `Não existem ocorrências num raio de ${radius} km.`;
}

document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    clearMessage(authMessage);
    if (!supabase) {
        const configError = getSupabaseConfigError();
        if (configError) {
            showMessage(authMessage, configError);
            return;
        }
        await initializeSupabase();
        if (!supabase) return;
    }

    const email = document.querySelector('#auth-email').value.trim();
    const password = document.querySelector('#auth-password').value;
    const button = document.querySelector('#auth-submit');
    button.disabled = true;
    button.textContent = 'A validar…';
    try {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) showMessage(authMessage, translateAuthError(result.error));
    } catch (error) {
        showMessage(authMessage, `Não foi possível contactar o serviço de autenticação. Verifica a ligação à internet e tenta novamente. (${error.message})`);
    } finally {
        button.textContent = 'Entrar';
        button.disabled = !supabase;
    }
});

document.querySelector('#toggle-password').addEventListener('click', event => {
    const button = event.currentTarget;
    const password = document.querySelector('#auth-password');
    const isVisible = password.type === 'text';
    password.type = isVisible ? 'password' : 'text';
    button.textContent = isVisible ? 'Mostrar' : 'Ocultar';
    button.setAttribute('aria-label', isVisible ? 'Mostrar palavra-passe' : 'Ocultar palavra-passe');
    button.setAttribute('aria-pressed', String(!isVisible));
    password.focus();
});

function translateAuthError(error) {
    const message = error.message || 'Ocorreu um erro inesperado.';
    const normalized = message.toLocaleLowerCase('pt-PT');
    if (normalized.includes('invalid login credentials') || normalized.includes('invalid credentials')) {
        return 'Email ou palavra-passe incorretos.';
    }
    if (normalized.includes('email not confirmed')) {
        return 'Confirma o teu email antes de iniciar sessão.';
    }
    if (normalized.includes('too many requests')) {
        return 'Foram feitas demasiadas tentativas. Aguarda alguns minutos e tenta novamente.';
    }
    if (normalized.includes('user is banned') || normalized.includes('account is disabled')) {
        return 'Esta conta está desativada. Contacta um administrador.';
    }
    if (normalized.includes('failed to fetch') || normalized.includes('fetch')) {
        return 'Não foi possível contactar o Supabase. Verifica a ligação à internet e o URL do projeto.';
    }
    return `Não foi possível iniciar sessão: ${message}`;
}

document.querySelector('#sign-out').addEventListener('click', async () => {
    try {
        const { error } = await supabase.auth.signOut();
        if (error) showMessage(appMessage, error.message);
    } catch (error) {
        showMessage(appMessage, `Não foi possível terminar sessão: ${error.message}`);
    }
});

document.querySelector('#add-record').addEventListener('click', () => openRecordForm());
document.querySelector('#table-search').addEventListener('input', event => renderRows(event.currentTarget.value));
document.querySelector('#module-select').addEventListener('change', event => loadModule(event.currentTarget.value));
document.querySelector('#table-status-filter').addEventListener('change', () => renderRows(document.querySelector('#table-search').value));
document.querySelector('#table-fleet-filter').addEventListener('change', () => loadModule(activeModule));
document.querySelector('#nearby-search').addEventListener('click', searchNearbyOccurrences);
document.querySelector('#use-current-location').addEventListener('click', () => {
    if (!navigator.geolocation) {
        showMessage(appMessage, 'Este dispositivo ou navegador não disponibiliza geolocalização.');
        return;
    }
    navigator.geolocation.getCurrentPosition(
        position => {
            document.querySelector('#nearby-latitude').value = position.coords.latitude.toFixed(6);
            document.querySelector('#nearby-longitude').value = position.coords.longitude.toFixed(6);
            clearMessage(appMessage);
        },
        error => showMessage(appMessage, `Não foi possível obter a localização: ${error.message}`),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
});

tableBody.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const record = rows[Number(button.dataset.index)];
    if (!record) return;
    if (button.dataset.action === 'edit') {
        await openRecordForm(record);
        return;
    }
    if (button.dataset.action === 'history') {
        await showMotorcycleHistory(record);
        return;
    }
    if (button.dataset.action === 'deactivate') {
        if (!window.confirm(`Desativar a conta ${record.email}? O utilizador deixará de poder iniciar sessão.`)) return;
        try {
            const { error } = await invokeAdminUsers({ action: 'deactivate', user_id: record.user_id });
            if (error) showMessage(appMessage, `Não foi possível desativar a conta: ${error.message}`);
            else await loadModule(activeModule);
        } catch (error) {
            showMessage(appMessage, `Não foi possível desativar a conta: ${error.message}`);
        }
        return;
    }
    if (!window.confirm('Apagar este registo? Esta ação não pode ser desfeita.')) return;
    const { error } = await applyRecordFilter(record, modules[activeModule]).delete();
    if (error) showMessage(appMessage, `Não foi possível apagar o registo: ${error.message}`);
    else await loadModule(activeModule);
});

document.querySelector('#record-form').addEventListener('submit', async event => {
    event.preventDefault();
    const module = modules[activeModule];
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (module.special === 'users' && !editingRecord
        && payload.password !== payload.password_confirmation) {
        document.querySelector('#field-password_confirmation').setCustomValidity('As palavras-passe não coincidem.');
        document.querySelector('#field-password_confirmation').reportValidity();
        return;
    }
    module.fields.forEach(field => {
        if (payload[field.name] === '') payload[field.name] = null;
        if (field.type === 'number' && payload[field.name] !== null) payload[field.name] = Number(payload[field.name]);
        if (field.type === 'select' && field.options?.includes('true') && payload[field.name] !== null) payload[field.name] = payload[field.name] === 'true';
        if (field.type === 'datetime-local' && payload[field.name]) payload[field.name] = new Date(payload[field.name]).toISOString();
    });
    if (module.table === 'interventions' && payload.status === 'completed' && !payload.ended_at) {
        payload.ended_at = new Date().toISOString();
    }

    const saveButton = document.querySelector('#save-record');
    saveButton.disabled = true;
    try {
        let result;
        if (module.special === 'users') {
            delete payload.password_confirmation;
            if (payload.password === null) payload.password = '';
            result = await invokeAdminUsers({
                action: editingRecord ? 'update' : 'create',
                ...(editingRecord ? { user_id: editingRecord.user_id } : {}),
                ...payload
            });
        } else if (editingRecord) {
            result = await applyRecordFilter(editingRecord, module).update(payload);
        } else {
            result = await supabase.from(module.table).insert(payload);
        }
        if (result.error) {
            showMessage(appMessage, `Não foi possível guardar o registo: ${result.error.message}`);
            return;
        }
        modal.hide();
        await loadModule(activeModule);
    } catch (error) {
        showMessage(appMessage, `Não foi possível guardar o registo: ${error.message}`);
    } finally {
        saveButton.disabled = false;
    }
});

document.querySelector('#profile-form').addEventListener('submit', async event => {
    event.preventDefault();
    const saveButton = document.querySelector('#save-profile');
    saveButton.disabled = true;
    try {
        const fullName = document.querySelector('#profile-full-name').value.trim();
        const phone = document.querySelector('#profile-phone').value.trim() || null;
        const email = document.querySelector('#profile-email').value.trim().toLowerCase();
        const { error: profileError } = await supabase.from('profiles')
            .update({ full_name: fullName, phone })
            .eq('user_id', currentUser.id);
        if (profileError) {
            showMessage(appMessage, `Não foi possível atualizar os dados pessoais: ${profileError.message}`);
            return;
        }
        if (email !== (currentUser.email || '').toLowerCase()) {
            const { data, error } = await supabase.auth.updateUser({ email });
            if (error) {
                showMessage(appMessage, `Os dados pessoais foram guardados, mas não foi possível alterar o email: ${error.message}`);
                return;
            }
            if (data.user) currentUser = data.user;
            showMessage(appMessage, 'Dados guardados. Confirma a alteração do email através da mensagem enviada pelo Supabase.', 'success');
        } else {
            showMessage(appMessage, 'Dados pessoais atualizados.', 'success');
        }
        currentProfile = { ...currentProfile, full_name: fullName, phone };
        document.querySelector('#account-label').textContent = `${fullName} · ${labelFor(currentProfile.role)}`;
    } catch (error) {
        showMessage(appMessage, `Não foi possível atualizar os dados pessoais: ${error.message}`);
    } finally {
        saveButton.disabled = false;
    }
});

async function initializeSupabase() {
    const setupMessage = document.querySelector('#auth-setup-message');
    const submitButton = document.querySelector('#auth-submit');
    const configError = getSupabaseConfigError();
    if (configError) {
        showLogin();
        setupMessage.classList.remove('d-none');
        showMessage(authMessage, configError);
        submitButton.disabled = true;
        return;
    }

    setupMessage.classList.add('d-none');
    submitButton.disabled = true;
    submitButton.textContent = 'A ligar…';
    try {
        const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2?bundle');
        supabase = createClient(config.url, config.anonKey);
        supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'INITIAL_SESSION') return;
            if (session?.user) {
                showApplication(session.user).catch(error => {
                    showLogin();
                    showMessage(authMessage, `Não foi possível carregar a tua conta: ${error.message}`);
                    console.error('Falha ao carregar a conta autenticada:', error);
                });
            } else {
                showLogin();
            }
        });
        const { data, error } = await supabase.auth.getSession();
        if (error) showMessage(authMessage, translateAuthError(error));
        if (data.session?.user) await showApplication(data.session.user);
        else {
            showLogin();
            clearMessage(authMessage);
        }
    } catch (error) {
        showLogin();
        showMessage(authMessage, `Não foi possível ligar ao Supabase. Confirma o URL e a chave pública do projeto e verifica a ligação à internet. (${error.message})`);
        console.error('Falha ao carregar o SDK do Supabase:', error);
        supabase = null;
    } finally {
        submitButton.textContent = 'Entrar';
        submitButton.disabled = Boolean(getSupabaseConfigError());
    }
}

initializeSupabase();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.error('Falha ao registar o service worker:', error)));
}