// The content pack in a real Graylog, which scripts/e2e.sh starts: installed as its README says, with messages in over
// GELF and found again by their new fields.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [graylog] = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, seconds, check) {
    let last;
    for (let i = 0; i < seconds; i++) {
        const found = await check().catch((error) => ((last = error), undefined));
        if (found) {
            return found;
        }
        await sleep(1000);
    }
    throw new Error(`${what}: not in ${seconds} s${last ? `, ${last.message}` : ''}`);
}

async function call(method, path, body) {
    const res = await fetch(`http://${graylog}:9000/api/${path}`, {
        method,
        headers: {
            authorization: `Basic ${btoa('admin:admin')}`,
            accept: 'application/json',
            'content-type': 'application/json',
            'x-requested-by': 'test',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
        throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
    }
    return text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text;
}

// What the API answers: every field of a paid plan, a free key's fields alone, or a refusal.
const place = {
    country: 'DE',
    country_name: 'Germany',
    region: 'Hesse',
    city: 'Frankfurt am Main',
    timezone: 'Europe/Berlin',
};
const flags = ['vpn', 'tor', 'relay', 'hosting', 'resproxy', 'mobproxy', 'dcproxy', 'ispproxy', 'pubproxy'];
const answers = {
    '185.65.134.1': {
        location: { ...place, latitude: 50.11092, longitude: 8.68213 },
        asn: { asn: 64497, name: 'Example Hosting', type: 'hosting' },
        company: { name: 'Example Hosting', domain: 'example.net', type: 'hosting' },
        abuse: { email: 'abuse@example.net' },
        hostname: 'vpn.example.net',
        ...Object.fromEntries(flags.map((flag) => [`is_${flag}`, flag === 'vpn' || flag === 'hosting'])),
        vpn: { provider: 'example_vpn' },
        relay: {},
        hosting: { provider: 'example_hosting' },
    },
    '81.2.69.142': {
        location: { country: 'NL', country_name: 'The Netherlands', timezone: 'Europe/Amsterdam' },
        asn: { asn: 64498, name: 'Example Telecom' },
        hostname: '',
        is_tor: false,
        tor: {},
        is_relay: false,
        relay: {},
        is_anycast: false,
    },
    '2606:4700::1111': { location: { country: 'SE' }, asn: { asn: 64499, name: 'Example Networks' }, is_tor: true },
};
const asked = [];
createServer((req, res) => {
    const ip = decodeURIComponent(req.url.slice(1));
    asked.push({ ip, method: req.method, headers: req.headers });
    const found = req.headers['x-api-key'] === 'test-key' ? answers[ip] : undefined;
    res.writeHead(found ? 200 : req.headers['x-api-key'] === 'test-key' ? 429 : 401, {
        'content-type': 'application/json',
    });
    res.end(JSON.stringify(found ? { ip, ...found } : { rc: 'QUOTA_EXCEEDED' }));
}).listen(8080);

await until('Graylog', 240, async () => (await call('GET', 'system')).lifecycle === 'running');
const pack = JSON.parse(readFileSync('/pack.json'));
await call('POST', 'system/content_packs', pack);
const parameters = { INTERNETDATA_API_KEY: { '@type': 'string', '@value': 'test-key' } };
const request = { comment: 'test', parameters };
const install = `system/content_packs/${pack.id}/${pack.rev}/installations`;
// Graylog 7 takes the installation wrapped, for sharing what it makes, and Graylog 6 bare.
await call('POST', install, { entity: request, share_request: null }).catch(() => call('POST', install, request));

// Graylog starts an adapter in its own time, and its table finds nothing until then.
let probes = 0;
async function started() {
    let answered = 0;
    await until('the lookup table', 120, async () => {
        const before = asked.length;
        await call('GET', `system/lookup/tables/internetdata/query?key=192.0.2.${++probes}`);
        answered = asked.length > before ? answered + 1 : 0;
        return answered === 3;
    });
}
// Before the change too, as whoever opens the page would find it: changed in the same second as the installation, the
// adapter once answered nothing for a minute.
await started();

// The two steps the README gives: how long a failure is remembered, and the streams.
const table = await call('GET', 'system/lookup/tables/internetdata?resolve=true');
const adapter = Object.values(table.data_adapters)[0];
await call('PUT', `system/lookup/adapters/${adapter.id}`, {
    ...adapter,
    custom_error_ttl: 1,
    custom_error_ttl_enabled: true,
    custom_error_ttl_unit: 'HOURS',
});
await started();
asked.length = 0;
const pipelines = await call('GET', 'system/pipelines/pipeline');
const pipeline = pipelines.find((one) => one.title === 'InternetData');
await call('POST', 'system/pipelines/connections/to_stream', {
    stream_id: '000000000000000000000001',
    pipeline_ids: [pipeline.id],
});

const input = {
    title: 'test',
    type: 'org.graylog2.inputs.gelf.http.GELFHttpInput',
    global: true,
    configuration: { bind_address: '0.0.0.0', port: 12201, recv_buffer_size: 1048576, idle_writer_timeout: 60 },
};
await call('POST', 'system/inputs', input);
const send = (fields) =>
    fetch(`http://${graylog}:12201/gelf`, {
        method: 'POST',
        body: JSON.stringify({ version: '1.1', host: 'test', ...fields }),
    });
await until('the input', 60, async () => (await send({ short_message: 'warm-up' })).ok);

async function message(name, fields) {
    await send({
        short_message: name,
        ...Object.fromEntries(Object.entries(fields).map(([key, one]) => [`_${key}`, one])),
    });
    return found(`message:"${name}"`);
}
const found = (query) =>
    until(query, 60, async () => {
        const params = new URLSearchParams({ query, range: '3600', limit: '1' });
        return (await call('GET', `search/universal/relative?${params}`)).messages[0]?.message;
    });
const added = (all) =>
    Object.fromEntries(Object.entries(all).filter(([name]) => /^(source|destination)_(ip_|geo_|as_)/.test(name)));

assert.deepEqual(added(await message('a VPN', { source_ip: '185.65.134.1', destination_ip: '10.0.0.1' })), {
    source_geo_country_iso: 'DE',
    source_geo_country: 'Germany',
    source_geo_region: 'Hesse',
    source_geo_city: 'Frankfurt am Main',
    source_geo_timezone: 'Europe/Berlin',
    source_geo_coordinates: '50.11092,8.68213',
    source_geo_name: 'Frankfurt am Main, DE',
    source_as_number: '64497',
    source_as_organization: 'Example Hosting',
    source_ip_as_type: 'hosting',
    source_ip_hostname: 'vpn.example.net',
    source_ip_company: 'Example Hosting',
    source_ip_company_domain: 'example.net',
    source_ip_company_type: 'hosting',
    source_ip_abuse_email: 'abuse@example.net',
    source_ip_vpn: true,
    source_ip_vpn_provider: 'example_vpn',
    source_ip_tor: false,
    source_ip_relay: false,
    source_ip_hosting: true,
    source_ip_hosting_provider: 'example_hosting',
    source_ip_residential_proxy: false,
    source_ip_mobile_proxy: false,
    source_ip_datacenter_proxy: false,
    source_ip_isp_proxy: false,
    source_ip_public_proxy: false,
});
// A free key's answer leaves the rest out, so no field says false of what it never looked at.
assert.deepEqual(added(await message('a free key', { destination_ip: '81.2.69.142' })), {
    destination_geo_country_iso: 'NL',
    destination_geo_country: 'The Netherlands',
    destination_geo_timezone: 'Europe/Amsterdam',
    destination_as_number: '64498',
    destination_as_organization: 'Example Telecom',
    destination_ip_tor: false,
    destination_ip_relay: false,
});
assert.equal((await message('IPv6', { source_ip: '2606:4700::1111' })).source_ip_tor, true);
assert.equal((await found('source_ip_vpn:true AND source_as_number:64497')).message, 'a VPN');

// Nothing but the address goes out, once for each, and none for one that is private or no address.
for (const source_ip of [
    '10.1.2.3',
    '192.168.1.1',
    '127.0.0.1',
    '100.64.0.1',
    '169.254.1.1',
    '198.18.5.9',
    '203.0.113.7',
    '255.255.255.255',
    'fe80::1',
    '::1',
    'fd00::1',
    '2001:db8::7',
    'fec0::1',
    '64:ff9b:1::a00:1',
    '3fff::1',
    'nonsense',
    '',
]) {
    assert.deepEqual(added(await message(`private ${source_ip}.`, { source_ip })), {}, source_ip);
}
await message('again', { source_ip: '185.65.134.1' });
assert.deepEqual(asked.map(({ ip }) => ip).sort(), ['185.65.134.1', '2606:4700::1111', '81.2.69.142']);
const {
    'user-agent': agent,
    'x-api-key': key,
    accept,
    host,
    connection,
    'accept-encoding': encoding,
    ...more
} = asked[0].headers;
assert.deepEqual(
    [asked[0].method, agent, key, more],
    ['GET', `internetdata-graylog/${pack.description.match(/Version (\S+)\./)[1]}`, 'test-key', {}],
);

// A spent quota adds nothing and holds nothing up, and Graylog remembers it for as long as it was told.
asked.length = 0;
for (const name of ['refused', 'refused again']) {
    assert.deepEqual(added(await message(name, { source_ip: '8.8.4.4' })), {});
}
assert.equal(asked.length, 1);

// IP ASN as a lookup table of its own, in a Graylog that has its type check off.
const asn = await call('POST', 'system/lookup/adapters', {
    name: 'internetdata-asn',
    title: 'InternetData IP ASN',
    description: '',
    config: {
        type: 'maxmind_geoip',
        path: '/databases/ip_asn_v1.mmdb',
        database_type: 'IPINFO_ASN',
        check_interval: 1,
        check_interval_unit: 'MINUTES',
    },
});
const network = await until('IP ASN', 20, async () => {
    const { multi_value: values } = await call('GET', `system/lookup/adapters/${asn.name}/query?key=198.51.100.10`);
    return values?.asn && values;
});
assert.deepEqual(
    [network.asn_numeric, network.name, network.type, network.domain],
    [64497, 'Example Hosting', 'hosting', 'example.net'],
);

// Graylog has no upgrade of a pack in place: installing the next revision beside the one in use fails, and leaves that
// one working.
const next = structuredClone(pack);
next.rev += 1;
for (const { type, data } of next.entities) {
    if (type.name === 'url_allowlist_entry') {
        data.id = data.id.replace(/\d{4}$/, String(next.rev).padStart(4, '0'));
    } else if (type.name === 'pipeline_rule') {
        data.source['@value'] = data.source['@value'].replace('\nend', '\n  // The next revision.\nend');
    }
}
await call('POST', 'system/content_packs', next);
const beside = install.replace(/\d+\/installations$/, `${next.rev}/installations`);
const refused = await call('POST', beside, { entity: request, share_request: null }).then(() => false, () => true);
assert.equal(refused, true, 'a second installation went through: the README says to uninstall first');
answers['9.9.9.9'] = answers['185.65.134.1'];
assert.equal((await message('after it', { source_ip: '9.9.9.9' })).source_ip_vpn, true);
// An IPv4 address whose first bits are those of 3fff::/20.
answers['63.255.0.1'] = answers['185.65.134.1'];
assert.equal((await message('alike', { source_ip: '63.255.0.1' })).source_ip_vpn, true);

const installed = (await call('GET', `system/content_packs/${pack.id}/installations`)).installations[0];
// What the README says of who can read the key.
assert.ok(JSON.stringify(installed).includes('test-key'), 'the installation shows the key');
await call('DELETE', `system/content_packs/${pack.id}/installations/${installed._id}`);
assert.equal(
    (await call('GET', 'system/pipelines/pipeline')).some((one) => one.title === 'InternetData'),
    false,
);
console.log(
    `ok: Graylog ${(await call('GET', 'system')).version} installs the pack, which enriches messages and fails open`,
);
process.exit(0);
