const https = require('https');

// Proxy a la API de Red Suma. Trae TODAS las propiedades del equipo (todas las
// páginas), con agente e imágenes. Acepta parámetros opcionales por query
// (status, operation_type, property_type, pageSize, include, etc.) que se
// reenvían a la API. La clave vive solo en el servidor (REDSUMA_API_KEY).

function fetchPage(apiKey, params, page) {
    return new Promise(function (resolve, reject) {
        const qs = new URLSearchParams(params);
        qs.set('page', String(page));
        const options = {
            hostname: 'admin.redsuma.com.ar',
            path: '/api/v1/properties?' + qs.toString(),
            method: 'GET',
            headers: { 'Authorization': 'Bearer ' + apiKey },
        };
        const r = https.request(options, function (pr) {
            let body = '';
            pr.on('data', function (c) { body += c; });
            pr.on('end', function () {
                if (pr.statusCode >= 400) {
                    return reject(new Error('API ' + pr.statusCode + ': ' + body.slice(0, 200)));
                }
                try { resolve(JSON.parse(body)); }
                catch (e) { reject(new Error('parse: ' + body.slice(0, 200))); }
            });
        });
        r.on('error', reject);
        r.end();
    });
}

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');

    const apiKey = process.env.REDSUMA_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: 'API key no configurada' });
    }

    // Parámetros: lo que venga por query, con defaults sensatos.
    const url = new URL(req.url, 'http://localhost');
    const params = {};
    url.searchParams.forEach(function (v, k) {
        if (k !== 'nc' && k !== 'page') params[k] = v;
    });
    if (!params.include) params.include = 'agent,images';
    if (!params.pageSize) params.pageSize = '100';
    if (!params.status) params.status = 'ACTIVE'; // solo propiedades disponibles (no archivadas/cerradas/vencidas)

    try {
        const first = await fetchPage(apiKey, params, 1);
        let all = (first.data || []).slice();
        const pag = first.pagination || {};
        const lastPage = pag.last_page || 1;
        for (let p = 2; p <= lastPage; p++) {
            const pg = await fetchPage(apiKey, params, p);
            all = all.concat(pg.data || []);
        }
        res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
        res.status(200).json({ data: all, total: all.length, pagination: pag });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};
