// Supabase de mentira: guarda las tablas en memoria, responde como el de verdad y anota cada operación en "calls".
//   fail(q):          si devuelve un error, la operación falla con ese error
//   client.delayFor:  si devuelve una promesa, la respuesta espera (red lenta)
//   client.emit:      avisa un cambio por tiempo real
const MAX_ROWS = 1000;

function fakeSupabase(initialTables = {}, { fail } = {}) {
    const tables = {};
    for (const [name, rows] of Object.entries(initialTables)) tables[name] = rows.map(row => ({ ...row }));
    const calls = [];
    const listeners = [];
    let lastId = 0;

    const compare = (a, b) => a === b ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : 1;
    const checks = {
        eq: (value, expected) => String(value) === String(expected),
        is: (value, expected) => (value ?? null) === expected,
        in: (value, list) => list.map(String).includes(String(value)),
        gte: (value, limit) => value >= limit,
        gt: (value, limit) => value > limit,
        lte: (value, limit) => value <= limit,
        lt: (value, limit) => value < limit,
        like: (value, pattern) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`).test(value)
    };

    function execute(query) {
        calls.push({ table: query.table, op: query.op, payload: query.payload, filters: query.filters });
        const error = fail && fail(query);
        if (error) return { data: null, error, count: null };
        if (!tables[query.table]) {
            if (query.table === 'historial') return { data: null, error: null, count: null };
            return { data: null, count: null, error: { message: `relation "${query.table}" does not exist`, code: '42P01' } };
        }
        const isMatch = row => query.filters.every(([kind, column, value]) => checks[kind](row[column], value));
        const rows = tables[query.table];
        const answer = changed => ({ data: query.returning ? changed.map(row => ({ ...row })) : null, error: null, count: null });
        if (query.op === 'insert') {
            const created = [].concat(query.payload).map(row => ({ id: `db-${++lastId}`, created_at: '2026-11-05T10:00:00+00:00', ...row }));
            rows.push(...created);
            return answer(created);
        }
        if (query.op === 'update') {
            const changed = rows.filter(isMatch);
            changed.forEach(row => Object.assign(row, query.payload));
            return answer(changed);
        }
        if (query.op === 'delete') {
            tables[query.table] = rows.filter(row => !isMatch(row));
            return answer(rows.filter(isMatch));
        }
        const found = rows.filter(isMatch).map(row => ({ ...row }));
        found.sort((a, b) => query.order.reduce((result, [column, ascending]) =>
            result || compare(a[column], b[column]) * (ascending ? 1 : -1), 0));
        const [from, to] = query.range || [0, Infinity];
        const page = found.slice(from, Math.min(to + 1, from + MAX_ROWS));
        if (query.single) return { data: page[0] || null, error: null, count: null };
        return { data: page, error: null, count: query.count ? found.length : null };
    }

    const client = {
        tables, calls,
        from(table) {
            const query = { table, op: 'select', filters: [], order: [], payload: null };
            const write = op => payload => { Object.assign(query, { op, payload }); return builder; };
            const builder = {
                select(columns, options = {}) {
                    if (query.op === 'select') query.count = Boolean(options.count);
                    else query.returning = true;
                    return builder;
                },
                insert: write('insert'), update: write('update'), upsert: write('insert'), delete: write('delete'),
                order(column, { ascending = true } = {}) { query.order.push([column, ascending]); return builder; },
                range(from, to) { query.range = [from, to]; return builder; },
                limit(count) { query.range = [0, count - 1]; return builder; },
                maybeSingle() { query.single = true; return builder; },
                single() { query.single = true; return builder; },
                then(resolve, reject) {
                    const result = execute(query); // Se ejecuta al momento: delayFor solo demora la respuesta
                    const delay = client.delayFor && client.delayFor(query);
                    return (delay ? delay.then(() => result) : Promise.resolve(result)).then(resolve, reject);
                }
            };
            Object.keys(checks).forEach(kind => {
                builder[kind] = (column, value) => { query.filters.push([kind, column, value]); return builder; };
            });
            return builder;
        },
        rpc: async (name, args) => {
            calls.push({ op: 'rpc', name, args });
            return { data: null, error: { message: `function ${name} does not exist` } };
        },
        channel() {
            const channel = {
                on(_, { table }, handler) { listeners.push({ table, handler }); return channel; },
                subscribe(handler) { channel.notify = handler; client.channels.push(channel); return channel; }
            };
            return channel;
        },
        channels: [],
        removeChannel() { listeners.length = 0; },
        emit(table, change) { listeners.filter(item => item.table === table).forEach(({ handler }) => handler(change)); }
    };
    return client;
}

module.exports = { fakeSupabase };
