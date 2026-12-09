const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { createServer } = require('../server');

let server;
let baseUrl;
let temporaryDirectory;

before(async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'smartfeedback-auth-'));
    server = createServer({ userStorePath: path.join(temporaryDirectory, 'users.json') });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) {
        const closed = new Promise((resolve) => server.close(resolve));
        server.closeAllConnections();
        await closed;
    }
    if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true });
    }
});

test('registra una cuenta, rechaza duplicados y autentica una sesión', async () => {
    const loginPage = await fetch(`${baseUrl}/login.html`);
    assert.equal(loginPage.status, 200);
    assert.match(await loginPage.text(), /js\/auth\.js/);

    const invalidRegistration = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            nombre: 'María Pérez',
            correo: 'maria@example.com',
            password: 'corta'
        })
    });
    assert.equal(invalidRegistration.status, 400);
    assert.equal((await invalidRegistration.json()).error.codigo, 'INVALID_PASSWORD');

    const registration = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            nombre: 'María Pérez',
            correo: 'Maria@Example.com',
            password: 'una-clave-segura'
        })
    });
    assert.equal(registration.status, 201);
    const registered = await registration.json();
    assert.equal(registered.usuario.correo, 'maria@example.com');
    assert.equal('passwordHash' in registered.usuario, false);

    const duplicateRegistration = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            nombre: 'María Pérez',
            correo: 'maria@example.com',
            password: 'una-clave-segura'
        })
    });
    assert.equal(duplicateRegistration.status, 409);

    const invalidLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'maria@example.com', password: 'clave-incorrecta' })
    });
    assert.equal(invalidLogin.status, 401);

    const login = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: 'MARIA@example.com', password: 'una-clave-segura' })
    });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /HttpOnly/);
    assert.match(login.headers.get('set-cookie'), /SameSite=Lax/);
    const cookie = login.headers.get('set-cookie').split(';', 1)[0];

    const session = await fetch(`${baseUrl}/api/v1/auth/session`, {
        headers: { Cookie: cookie }
    });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).usuario.id, registered.usuario.id);

    const unauthenticatedSession = await fetch(`${baseUrl}/api/v1/auth/session`);
    assert.equal(unauthenticatedSession.status, 401);

    const storedUsers = JSON.parse(await readFile(path.join(temporaryDirectory, 'users.json'), 'utf8'));
    assert.notEqual(storedUsers[0].passwordHash, 'una-clave-segura');
    assert.equal(storedUsers[0].passwordHash.length, 128);
});
