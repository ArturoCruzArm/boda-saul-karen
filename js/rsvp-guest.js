// rsvp-guest.js — Sistema RSVP Profesional (lado del invitado)
// Lee ?inv=TOKEN, carga datos desde Supabase, maneja confirmacion
(function () {
    const SB_URL  = 'https://nzpujmlienzfetqcgsxz.supabase.co';
    const SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im56cHVqbWxpZW56ZmV0cWNnc3h6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2ODYzMzYsImV4cCI6MjA5MDI2MjMzNn0.xl3lsb-KYj5tVLKTnzpbsdEGoV9ySnswH4eyRuyEH1s';
    const SB_H = { 'apikey': SB_ANON, 'Authorization': 'Bearer ' + SB_ANON, 'Content-Type': 'application/json' };

    const token = new URLSearchParams(window.location.search).get('inv');
    if (!token) return; // No hay token — invitacion generica, nada que hacer

    let guestData = null;

    // ── Cargar invitado por token ────────────────────────────────────────────
    async function loadGuest() {
        try {
            const r = await fetch(
                `${SB_URL}/rest/v1/invitados?token=eq.${encodeURIComponent(token)}&select=id,nombre,pases_asignados,status,asiste,confirmacion_nombre,pases_confirmados,mensaje,mesa_asignada,mesa:mapa_elementos(etiqueta)`,
                { headers: SB_H }
            );
            const rows = await r.json();
            if (!rows.length) { showNotFound(); return; }
            guestData = rows[0];
            renderGuestExperience();
        } catch (e) {
            console.warn('RSVP: error cargando invitado', e);
        }
    }

    // ── Marcar como vista ────────────────────────────────────────────────────
    async function markAsViewed(id) {
        try {
            await fetch(`${SB_URL}/rest/v1/invitados?id=eq.${id}`, {
                method: 'PATCH',
                headers: Object.assign({}, SB_H, { 'Prefer': 'return=minimal' }),
                body: JSON.stringify({ status: 'vista', fecha_vista: new Date().toISOString() })
            });
        } catch (e) {}
    }

    // ── Enviar confirmacion ──────────────────────────────────────────────────
    async function submitRSVP(asiste, pases, nombre, mensaje) {
        const body = {
            status:              asiste ? 'confirmada' : 'declinada',
            asiste:              asiste,
            confirmacion_nombre: nombre,
            pases_confirmados:   pases,
            mensaje:             mensaje || null,
            fecha_confirmacion:  new Date().toISOString()
        };
        const r = await fetch(`${SB_URL}/rest/v1/invitados?id=eq.${guestData.id}`, {
            method: 'PATCH',
            headers: Object.assign({}, SB_H, { 'Prefer': 'return=minimal' }),
            body: JSON.stringify(body)
        });
        return r.ok;
    }

    // ── Renderizar experiencia personalizada ─────────────────────────────────
    function renderGuestExperience() {
        const g = guestData;

        // Personalizar seccion de bienvenida
        const section  = document.getElementById('personalizedWelcome');
        const textEl   = document.getElementById('guestWelcomeText');
        const pasesEl  = document.getElementById('guestPassesText');
        if (section && textEl && pasesEl) {
            textEl.textContent = g.nombre;
            pasesEl.innerHTML  = `<i class="fas fa-ticket-alt"></i> ${g.pases_asignados} ${g.pases_asignados === 1 ? 'pase asignado' : 'pases asignados'}`;
            section.style.display = 'block';
        }

        renderQr();
        try { localStorage.setItem('f7inv_boda-saul-karen', token); } catch (e) {}

        // Pre-llenar formulario
        const nameInput = document.getElementById('name');
        if (nameInput) nameInput.value = g.nombre;

        // Limitar select de pases al numero asignado
        const guestsSelect = document.getElementById('guests');
        if (guestsSelect) {
            guestsSelect.innerHTML = '<option value="">Selecciona...</option>';
            for (let i = 1; i <= g.pases_asignados; i++) {
                const opt = document.createElement('option');
                opt.value = i;
                opt.textContent = i === 1 ? '1 persona' : `${i} personas`;
                guestsSelect.appendChild(opt);
            }
            if (g.pases_asignados >= 1) guestsSelect.value = g.pases_asignados;
        }

        // Si ya confirmo → mostrar estado, ocultar form
        if (g.status === 'confirmada' || g.status === 'declinada') {
            showAlreadyConfirmed();
            return;
        }

        // Marcar como vista si estaba pendiente o enviada
        if (g.status === 'pendiente' || g.status === 'enviada') {
            markAsViewed(g.id);
        }

        // Enganchar el submit del formulario
        attachFormSubmit();
    }

    // ── QR de entrada + mesa asignada ───────────────────────────────────────
    function renderQr() {
        const g = guestData;
        const qrBox = document.getElementById('guestQrBox');
        const qrEl  = document.getElementById('guestQr');
        if (!qrBox || !qrEl) return;
        if (g.asiste === false || !window.QRCode) { qrBox.style.display = 'none'; return; }
        qrEl.innerHTML = '';
        new QRCode(qrEl, { text: 'F7IN:' + token, width: 200, height: 200, correctLevel: QRCode.CorrectLevel.M });
        const mesa = (g.mesa && g.mesa.etiqueta) || g.mesa_asignada;
        const mesaEl = document.getElementById('guestMesa');
        if (mesaEl) mesaEl.innerHTML = mesa
            ? `<i class="fas fa-chair"></i> Tu mesa: <b>${mesa}</b>`
            : 'Tu mesa se asignará pronto; vuelve a este enlace antes del evento.';
        qrBox.style.display = 'block';
    }

    // ── Ya confirmo anteriormente ────────────────────────────────────────────
    function showAlreadyConfirmed() {
        const rsvpSection = document.getElementById('rsvp');
        if (!rsvpSection) return;
        const g = guestData;
        const asiste = g.asiste;
        rsvpSection.innerHTML = `
            <div style="text-align:center;padding:40px 20px;background:rgba(255,255,255,0.05);border-radius:20px;border:2px solid var(--gold);">
                <div style="font-size:3rem;margin-bottom:16px;">${asiste ? '\uD83C\uDF89' : '\uD83D\uDC8C'}</div>
                <h2 style="color:var(--gold-lt);font-family:'Cormorant Garamond',serif;margin-bottom:12px;">
                    ${asiste ? '\u00a1Ya confirmaste tu asistencia!' : 'Gracias por avisarnos'}
                </h2>
                <p style="color:var(--cream);font-size:1.1rem;margin-bottom:8px;">
                    ${asiste
                        ? `Te esperamos con ${g.pases_confirmados} ${g.pases_confirmados === 1 ? 'lugar' : 'lugares'} reservados.`
                        : 'Lamentamos que no puedas acompa\u00f1arnos en este d\u00eda tan especial.'}
                </p>
                ${g.mensaje ? `<p style="color:#aaa;font-style:italic;margin-top:12px;">"${g.mensaje}"</p>` : ''}
            </div>`;
    }

    // ── No encontrado ────────────────────────────────────────────────────────
    function showNotFound() {
        const section = document.getElementById('personalizedWelcome');
        if (section) {
            section.style.display = 'block';
            section.innerHTML = `
                <div style="font-size:2rem;margin-bottom:12px;">\u2753</div>
                <h2 style="color:var(--gold);">Enlace no v\u00e1lido</h2>
                <p style="color:var(--cream);">Este enlace de invitaci\u00f3n no es v\u00e1lido o ha expirado.</p>`;
        }
    }

    // ── Enganchar submit del form ────────────────────────────────────────────
    function attachFormSubmit() {
        const form = document.getElementById('rsvpForm');
        if (!form) return;

        // Reemplazar el onsubmit original
        form.onsubmit = null;
        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const nombre    = (document.getElementById('name')?.value || '').trim();
            const pases     = parseInt(document.getElementById('guests')?.value || '1');
            const asisteSel = document.getElementById('attendance')?.value;
            const mensaje   = document.getElementById('message')?.value || '';

            if (!nombre || !asisteSel) return;
            const asiste = asisteSel === 'si';

            const btn = form.querySelector('button[type="submit"]');
            if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando...'; }

            const ok = await submitRSVP(asiste, pases, nombre, mensaje);

            if (ok) {
                const successEl = document.getElementById('successMessage');
                form.style.display = 'none';
                if (successEl) {
                    successEl.style.display = 'block';
                    successEl.innerHTML = `
                        <i class="fas fa-check-circle"></i>
                        ${asiste
                            ? `\u00a1Gracias ${nombre}! Tu asistencia con ${pases} ${pases === 1 ? 'persona' : 'personas'} ha sido confirmada.`
                            : `Gracias ${nombre} por avisarnos. \u00a1Te extra\u00f1aremos!`}`;
                }
                // Actualizar datos en memoria
                guestData.status              = asiste ? 'confirmada' : 'declinada';
                guestData.asiste              = asiste;
                guestData.pases_confirmados   = pases;
                guestData.confirmacion_nombre = nombre;
                guestData.mensaje             = mensaje;
                renderQr();
                if (asiste) document.getElementById('personalizedWelcome')?.scrollIntoView({ behavior: 'smooth' });
            } else {
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Enviar Confirmaci\u00f3n'; }
                alert('Hubo un error al enviar. Intenta de nuevo.');
            }
        });
    }

    // ── Init cuando el DOM este listo ────────────────────────────────────────
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', loadGuest);
    } else {
        loadGuest();
    }

    // Suprimir la funcion original para que no conflictue
    window._rsvpGuestLoaded = true;
})();
