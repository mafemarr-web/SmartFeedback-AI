async function enviarSolicitudAuth(ruta, datos) {
    const respuesta = await fetch(ruta, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(datos)
    });
    const resultado = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(resultado.error?.mensaje || 'No fue posible completar la solicitud.');
    }
    return resultado;
}

function mostrarMensajeAuth(elemento, mensaje, tipo) {
    elemento.textContent = mensaje;
    elemento.classList.toggle('is-error', tipo === 'error');
    elemento.classList.toggle('is-success', tipo === 'success');
    elemento.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
}

const formRegistro = document.getElementById('formRegistro');
if (formRegistro) {
    const nombre = document.getElementById('nombre');
    const correo = document.getElementById('correo');
    const password = document.getElementById('password');
    const confirmarPassword = document.getElementById('confirmarPassword');
    const mensaje = document.getElementById('authMessage');
    const boton = formRegistro.querySelector('button[type="submit"]');

    function mostrarError(campo, texto) {
        const error = document.getElementById(`error${campo.id.charAt(0).toUpperCase()}${campo.id.slice(1)}`);
        error.textContent = texto;
        campo.setAttribute('aria-invalid', texto ? 'true' : 'false');
        return texto === '';
    }

    function validarFormulario() {
        const validaciones = [
            mostrarError(nombre, !nombre.value.trim()
                ? 'El nombre es obligatorio.'
                : /^[A-Za-zÀ-ÿ\s]+$/.test(nombre.value.trim())
                    ? ''
                    : 'El nombre solo puede contener letras y espacios.'),
            mostrarError(correo, !correo.value.trim()
                ? 'El correo electrónico es obligatorio.'
                : correo.validity.typeMismatch
                    ? 'Introduce un correo electrónico válido con @.'
                    : ''),
            mostrarError(password, !password.value
                ? 'La contraseña es obligatoria.'
                : password.value.length < 12
                    ? 'La contraseña debe tener al menos 12 caracteres.'
                    : ''),
            mostrarError(confirmarPassword, !confirmarPassword.value
                ? 'Confirma tu contraseña.'
                : confirmarPassword.value !== password.value
                    ? 'Las contraseñas no coinciden.'
                    : '')
        ];

        return validaciones.every(Boolean);
    }

    formRegistro.addEventListener('input', validarFormulario);
    formRegistro.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        mensaje.textContent = '';
        if (!validarFormulario()) {
            formRegistro.querySelector('[aria-invalid="true"]').focus();
            return;
        }

        boton.disabled = true;
        try {
            await enviarSolicitudAuth('/api/v1/auth/register', {
                nombre: nombre.value.trim(),
                correo: correo.value.trim(),
                password: password.value
            });
            mostrarMensajeAuth(mensaje, 'Cuenta creada. Ya puedes iniciar sesión.', 'success');
            formRegistro.reset();
            formRegistro.querySelectorAll('[aria-invalid]').forEach((campo) => {
                campo.setAttribute('aria-invalid', 'false');
            });
            formRegistro.querySelectorAll('.form-error').forEach((error) => {
                error.textContent = '';
            });
        } catch (error) {
            mostrarMensajeAuth(mensaje, error.message, 'error');
        } finally {
            boton.disabled = false;
        }
    });
}

const formLogin = document.getElementById('formLogin');
if (formLogin) {
    const mensaje = document.getElementById('authMessage');
    const parametros = new URLSearchParams(window.location.search);
    if (parametros.get('registro') === 'exitoso') {
        mostrarMensajeAuth(mensaje, 'Tu cuenta fue creada. Inicia sesión para continuar.', 'success');
    }

    formLogin.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        mensaje.textContent = '';
        const boton = formLogin.querySelector('button[type="submit"]');
        boton.disabled = true;

        try {
            await enviarSolicitudAuth('/api/v1/auth/login', {
                correo: document.getElementById('correo').value.trim(),
                password: document.getElementById('password').value
            });
            window.location.assign('dashboard.html');
        } catch (error) {
            mostrarMensajeAuth(mensaje, error.message, 'error');
        } finally {
            boton.disabled = false;
        }
    });
}
