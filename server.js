const { promisify } = require('node:util');
const { createServer: createHttpServer } = require('node:http');
const { randomBytes, randomUUID, scrypt, timingSafeEqual } = require('node:crypto');
const { mkdir, readFile, rename, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');

const scryptAsync = promisify(scrypt);
const projectDirectory = __dirname;
const sessionDurationMs = 8 * 60 * 60 * 1000;
const passwordKeyLength = 64;

class HttpError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

function sendJson(response, status, body, headers = {}) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers
    });
    response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
    let body = '';

    for await (const chunk of request) {
        body += chunk;
        if (Buffer.byteLength(body) > 10_240) {
            throw new HttpError(413, 'BODY_TOO_LARGE', 'La solicitud supera el tamaño permitido.');
        }
    }

    try {
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('El cuerpo debe ser un objeto JSON.');
        }
        return parsed;
    } catch {
        throw new HttpError(400, 'INVALID_JSON', 'Envía un cuerpo JSON válido.');
    }
}

function publicUser(user) {
    return {
        id: user.id,
        nombre: user.nombre,
        correo: user.correo,
        creadoEn: user.creadoEn
    };
}

function validateRegistration(data) {
    const nombre = typeof data.nombre === 'string' ? data.nombre.trim() : '';
    const correo = typeof data.correo === 'string' ? data.correo.trim().toLowerCase() : '';
    const password = typeof data.password === 'string' ? data.password : '';

    if (!nombre || nombre.length > 100 || !/^[A-Za-zÀ-ÿ\s]+$/.test(nombre)) {
        throw new HttpError(400, 'INVALID_NAME', 'Escribe un nombre válido (máximo 100 caracteres).');
    }
    if (correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
        throw new HttpError(400, 'INVALID_EMAIL', 'Introduce un correo electrónico válido.');
    }
    if (password.length < 12 || password.length > 128) {
        throw new HttpError(400, 'INVALID_PASSWORD', 'La contraseña debe tener entre 12 y 128 caracteres.');
    }

    return { nombre, correo, password };
}

async function hashPassword(password) {
    const salt = randomBytes(16);
    const derivedKey = await scryptAsync(password, salt, passwordKeyLength);
    return {
        passwordSalt: salt.toString('hex'),
        passwordHash: derivedKey.toString('hex')
    };
}

async function verifyPassword(password, user) {
    const expected = Buffer.from(user.passwordHash, 'hex');
    const salt = Buffer.from(user.passwordSalt, 'hex');
    if (expected.length !== passwordKeyLength || salt.length !== 16) {
        return false;
    }

    const actual = await scryptAsync(password, salt, passwordKeyLength);
    return timingSafeEqual(actual, expected);
}

function sessionCookie(value, maxAge) {
    const parts = [`sf_session=${value}`, 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${maxAge}`];
    if (process.env.NODE_ENV === 'production') {
        parts.push('Secure');
    }
    return parts.join('; ');
}

function getSessionId(request) {
    const cookies = request.headers.cookie || '';
    const sessionCookieValue = cookies
        .split(';')
        .map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith('sf_session='));

    return sessionCookieValue ? sessionCookieValue.slice('sf_session='.length) : '';
}

function createServer(options = {}) {
    const userStorePath = options.userStorePath || process.env.USER_STORE_PATH ||
        path.join(projectDirectory, 'data', 'users.json');
    const sessions = new Map();
    let writeQueue = Promise.resolve();

    async function readUsers() {
        try {
            return JSON.parse(await readFile(userStorePath, 'utf8'));
        } catch (error) {
            if (error.code === 'ENOENT') {
                return [];
            }
            throw error;
        }
    }

    async function writeUsers(users) {
        await mkdir(path.dirname(userStorePath), { recursive: true });
        const temporaryPath = `${userStorePath}.${randomUUID()}.tmp`;
        try {
            await writeFile(temporaryPath, JSON.stringify(users, null, 2), { flag: 'wx' });
            await rename(temporaryPath, userStorePath);
        } catch (error) {
            await rm(temporaryPath, { force: true });
            throw error;
        }
    }

    function updateUsers(update) {
        const operation = writeQueue.then(async () => {
            const users = await readUsers();
            const result = await update(users);
            await writeUsers(users);
            return result;
        });
        writeQueue = operation.catch(() => undefined);
        return operation;
    }

    async function authenticatedUser(request) {
        const sessionId = getSessionId(request);
        const session = sessions.get(sessionId);
        if (!session || session.expiresAt <= Date.now()) {
            sessions.delete(sessionId);
            return null;
        }

        const user = (await readUsers()).find((item) => item.id === session.userId);
        if (!user) {
            sessions.delete(sessionId);
            return null;
        }
        return user;
    }

    async function handleApi(request, response, url) {
        if (request.method === 'POST' && url.pathname === '/api/v1/auth/register') {
            const data = validateRegistration(await readJsonBody(request));
            const passwordData = await hashPassword(data.password);
            const user = await updateUsers((users) => {
                if (users.some((item) => item.correo === data.correo)) {
                    throw new HttpError(409, 'EMAIL_IN_USE', 'Ya existe una cuenta con ese correo electrónico.');
                }

                const newUser = {
                    id: randomUUID(),
                    nombre: data.nombre,
                    correo: data.correo,
                    ...passwordData,
                    creadoEn: new Date().toISOString()
                };
                users.push(newUser);
                return newUser;
            });

            sendJson(response, 201, { usuario: publicUser(user) });
            return;
        }

        if (request.method === 'POST' && url.pathname === '/api/v1/auth/login') {
            const data = await readJsonBody(request);
            const correo = typeof data.correo === 'string' ? data.correo.trim().toLowerCase() : '';
            const password = typeof data.password === 'string' ? data.password : '';
            if (!correo || correo.length > 254 || !password || password.length > 128) {
                throw new HttpError(400, 'INVALID_CREDENTIALS_FORMAT', 'Revisa el correo y la contraseña.');
            }

            const user = (await readUsers()).find((item) => item.correo === correo);
            if (!user || !(await verifyPassword(password, user))) {
                throw new HttpError(401, 'INVALID_CREDENTIALS', 'El correo o la contraseña no son correctos.');
            }

            const sessionId = randomBytes(32).toString('hex');
            sessions.set(sessionId, { userId: user.id, expiresAt: Date.now() + sessionDurationMs });
            sendJson(response, 200, { usuario: publicUser(user) }, {
                'Set-Cookie': sessionCookie(sessionId, sessionDurationMs / 1000)
            });
            return;
        }

        if (request.method === 'GET' && url.pathname === '/api/v1/auth/session') {
            const user = await authenticatedUser(request);
            if (!user) {
                throw new HttpError(401, 'UNAUTHENTICATED', 'Inicia sesión para continuar.');
            }
            sendJson(response, 200, { usuario: publicUser(user) });
            return;
        }

        throw new HttpError(404, 'NOT_FOUND', 'No se encontró el servicio solicitado.');
    }

    async function handleStatic(request, response, url) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
        }

        let pathname;
        try {
            pathname = decodeURIComponent(url.pathname);
        } catch {
            throw new HttpError(400, 'INVALID_PATH', 'La ruta solicitada no es válida.');
        }

        const requestedPath = pathname === '/' ? '/index.html' : pathname;
        const filePath = path.resolve(projectDirectory, `.${requestedPath}`);
        const relativePath = path.relative(projectDirectory, filePath);
        const allowedExtensions = new Set(['.html', '.css', '.js', '.svg', '.png', '.jpg', '.jpeg', '.webp']);
        const extension = path.extname(filePath).toLowerCase();
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath) || !allowedExtensions.has(extension)) {
            throw new HttpError(404, 'NOT_FOUND', 'No se encontró el recurso solicitado.');
        }

        let content;
        try {
            content = await readFile(filePath);
        } catch (error) {
            if (error.code === 'ENOENT' || error.code === 'EISDIR') {
                throw new HttpError(404, 'NOT_FOUND', 'No se encontró el recurso solicitado.');
            }
            throw error;
        }

        const contentTypes = {
            '.html': 'text/html; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.js': 'text/javascript; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp'
        };
        response.writeHead(200, {
            'Content-Type': contentTypes[extension],
            'X-Content-Type-Options': 'nosniff'
        });
        response.end(request.method === 'HEAD' ? undefined : content);
    }

    return createHttpServer(async (request, response) => {
        try {
            const url = new URL(request.url, 'http://localhost');
            if (url.pathname.startsWith('/api/')) {
                await handleApi(request, response, url);
            } else {
                await handleStatic(request, response, url);
            }
        } catch (error) {
            if (error instanceof HttpError) {
                sendJson(response, error.status, {
                    error: { codigo: error.code, mensaje: error.message }
                }, error.status === 405 ? { Allow: 'GET, HEAD' } : {});
                return;
            }
            console.error('Error al procesar la solicitud:', error);
            if (!response.headersSent) {
                sendJson(response, 500, {
                    error: { codigo: 'INTERNAL_ERROR', mensaje: 'Ocurrió un error interno.' }
                });
            } else {
                response.destroy();
            }
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT) || 3000;
    const server = createServer();
    server.listen(port, () => {
        console.log(`SmartFeedback está disponible en http://localhost:${port}`);
    });
}

module.exports = { createServer };
