async function verificarSesion() {
    try {
        const respuesta = await fetch('/api/v1/auth/session', {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' }
        });
        if (!respuesta.ok) {
            window.location.replace('login.html');
            return;
        }

        const resultado = await respuesta.json();
        document.getElementById('dashboard-title').textContent = `¡Hola, ${resultado.usuario.nombre}!`;
    } catch {
        window.location.replace('login.html');
    }
}

verificarSesion();
