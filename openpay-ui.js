(() => {
  'use strict';
  if (!window.supabase || !window.VALORAIA_CONFIG) return;
  const cfg = window.VALORAIA_CONFIG;
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const params = new URLSearchParams(location.search);
  const isCommercial = params.get('tipo') !== 'profesional';
  // Openpay agrega "id=<cargo>" a la liga de regreso; a veces con "?" aunque ya haya parámetros.
  const clean = v => String(v || '').split('?')[0];
  const returnedRequest = clean(params.get('solicitud')) || null;
  const testMode = clean(params.get('prueba')) === '1';
  const transactionId = (location.href.match(/[?&]id=([A-Za-z0-9]+)/) || [])[1] || '';
  const pendingKey = testMode ? 'valoraia_pending_commercial_test' : 'valoraia_pending_commercial_request';
  const root = document.getElementById('app');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const note = (text, error=false) => `<div class="status ${error ? 'error' : 'ok'}">${esc(text)}</div>`;

  function productCard() {
    return `<section class="commercial-product card" data-openpay-product>
      <div class="price-header"><div><span class="eyebrow">Servicio digital</span><h2>Conoce el costo antes de continuar</h2></div><div class="price-tag"><strong>${testMode ? '$1' : '$365'}</strong><span>MXN · ${testMode ? 'prueba sandbox' : 'precio final'}</span></div></div>
      <div class="delivery-grid"><div><h3>Recibirás</h3><ul class="check-list"><li>Opinión de valor comercial en PDF.</li><li>Valor y rango cuando exista evidencia suficiente; de lo contrario, diagnóstico y datos faltantes.</li><li>Comparables públicos utilizados y metodología.</li><li>Alcance y limitaciones del resultado.</li></ul></div><div><h3>Forma de entrega</h3><ul class="check-list"><li>Envío al correo registrado.</li><li>Descarga segura desde tu expediente.</li><li>Comprobante del pago de Openpay.</li><li>Si solicitas factura, recibirás PDF y XML cuando sea emitida.</li></ul></div></div>
      ${paymentTrust()}
      <div class="notice"><strong>Importante:</strong> Es una opinión orientativa y no sustituye un avalúo profesional firmado para crédito, juicio, garantía o trámites regulados.</div>
    </section>`;
  }

  // Requisitos del checklist de validación técnica de Openpay: leyenda, logotipos y mensaje de seguridad.
  function paymentTrust() {
    return `<div class="payment-trust" data-openpay-trust>
      <div class="trust-row"><span class="trust-label">Tarjeta de crédito o débito</span><span class="card-brands" aria-label="Tarjetas aceptadas: Visa, Mastercard y American Express"><span class="brand visa">VISA</span><span class="brand mastercard"><i></i><i></i><b>Mastercard</b></span><span class="brand amex">AMERICAN EXPRESS</span></span></div>
      <div class="trust-row"><span class="trust-label">Transacciones realizadas vía</span><span class="openpay-mark"><img src="assets/pagos/openpay-logo.svg" alt="Openpay by BBVA" width="138" height="34"></span></div>
      <p class="trust-legend">Algunos pagos se procesarán con la pasarela de pagos de Openpay. Tus pagos se realizan de forma segura con encriptación de 256 bits.</p>
      <p class="trust-policy">Pago único con tarjeta, en una sola exhibición. Una vez confirmado el pago no hay reembolsos ni devoluciones, porque el documento se genera en ese momento. Consulta los <a href="terminos.html#pagos" target="_blank" rel="noopener">términos y condiciones</a>.</p>
    </div>`;
  }

  function invoiceBlock() {
    return `<div class="invoice-box" data-openpay-invoice><div class="check"><input id="invoice_requested" type="checkbox" name="invoice_requested"><label for="invoice_requested"><strong>Necesito factura CFDI</strong><br><span class="muted">Captura los datos exactamente como aparecen en tu constancia fiscal.</span></label></div><div id="fiscal-fields" class="fields hidden"><div class="field"><label>RFC *</label><input name="fiscal_rfc" maxlength="13"></div><div class="field"><label>Nombre o razón social *</label><input name="fiscal_legal_name"></div><div class="field"><label>Código postal fiscal *</label><input name="fiscal_postal_code" maxlength="5" inputmode="numeric"></div><div class="field"><label>Régimen fiscal *</label><input name="fiscal_tax_regime" placeholder="Ej. 612 - Personas Físicas"></div><div class="field"><label>Uso del CFDI *</label><select name="fiscal_cfdi_use"><option value="">Selecciona</option><option value="G03">G03 - Gastos en general</option><option value="S01">S01 - Sin efectos fiscales</option></select></div><div class="field"><label>Correo fiscal</label><input name="fiscal_email" type="email"></div></div></div>`;
  }

  async function commercialSubmit(event) {
    event.preventDefault(); event.stopImmediatePropagation();
    const form = event.currentTarget, button = document.getElementById('send'), status = document.getElementById('rs'), fd = new FormData(form), payload = {};
    for (const [key,value] of fd.entries()) if(key!=='intake_files')payload[key] = value;
    payload.privacy_accepted = fd.get('privacy_accepted') === 'on';
    payload.marketing_consent = fd.get('marketing_consent') === 'on';
    payload.service_type = 'commercial';
    payload.invoice_requested = fd.get('invoice_requested') === 'on';
    payload.fiscal_data = payload.invoice_requested ? {
      rfc: String(fd.get('fiscal_rfc') || '').trim().toUpperCase(),
      legal_name: String(fd.get('fiscal_legal_name') || '').trim(),
      postal_code: String(fd.get('fiscal_postal_code') || '').trim(),
      tax_regime: String(fd.get('fiscal_tax_regime') || '').trim(),
      cfdi_use: String(fd.get('fiscal_cfdi_use') || '').trim(),
      email: String(fd.get('fiscal_email') || fd.get('client_email') || '').trim().toLowerCase()
    } : {};
    const invalid = window.valoraiaValidate ? window.valoraiaValidate(form) : [];
    if (invalid.length) { status.innerHTML = note('Falta completar: ' + invalid.join(', ') + '. Los marcamos en rojo en el formulario.', true); status.scrollIntoView?.({block:'nearest'}); return; }
    button.disabled = true;
    status.innerHTML = '<div class="status">Preparando tu expediente…</div>';
    try {
      const {validateIntakeFiles,uploadIntakeFiles,captureFingerprint}=await import('./upload-intake.mjs?v=2');
      const files=fd.getAll('intake_files').filter(file=>file.size);
      validateIntakeFiles(files);
      const land = ['terreno','rancho'].includes(payload.property_type)||(['bodega','industrial'].includes(payload.property_type)&&payload.comparison_area_basis==='land');
      const areaField = land ? 'land_area_m2' : 'built_area_m2';
      const area = Number(String(payload[areaField] || '').replace(',', '.'));
      const missing = [];
      if (!String(payload.region || '').trim()) missing.push(['region', 'Estado']);
      if (!String(payload.municipality || '').trim()) missing.push(['municipality', 'Municipio']);
      if (!Number.isFinite(area) || area <= 0) missing.push([areaField, land ? 'Terreno (m²)' : 'Construcción (m²)']);
      form.querySelectorAll('.field-missing').forEach(el => el.classList.remove('field-missing'));
      if (missing.length) {
        missing.forEach(([name]) => form.elements[name]?.classList.add('field-missing'));
        const first = form.elements[missing[0][0]];
        first?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => first?.focus({ preventScroll: true }), 350);
        throw new Error('Falta completar: ' + missing.map(m => m[1]).join(', ') + '. Los marcamos en rojo en el formulario.' + (land ? '' : ' Para casas, departamentos y locales se usa la superficie construida.'));
      }
      const auth=await db.auth.getSession();
      const fingerprint=await captureFingerprint(payload,auth.data.session?.user.id);
      // Only retry this exact capture. A stale paid/test request or a different
      // property must never be silently overwritten by starting another test.
      let requestId = sessionStorage.getItem(pendingKey+'_fingerprint')===fingerprint?sessionStorage.getItem(pendingKey):null;
      if (!requestId) {
        const saved = await db.rpc('submit_valuation_request', { payload });
        if (saved.error) throw saved.error;
        requestId = saved.data.request_id;
        sessionStorage.setItem(pendingKey, requestId);
        sessionStorage.setItem(pendingKey+'_fingerprint',fingerprint);
        window.valoraiaClearDraft?.();
      }
      await uploadIntakeFiles(db,auth.data.session?.user.id,requestId,files,(n,total)=>{status.textContent=`Guardando evidencia ${n}/${total} antes del pago…`;});
      status.textContent='Evidencia guardada. Preparando la liga de pago…';
      const checkout = await db.functions.invoke('openpay-create-checkout', { body: { request_id: requestId, test_mode: testMode } });
      if (checkout.error) {
        const detail = await checkout.error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || checkout.error.message);
      }
      if (checkout.data?.status === 'paid') { location.assign(`servicios.html?tipo=comercial&pago=regreso&solicitud=${encodeURIComponent(requestId)}`); return; }
      if (!checkout.data?.checkout_url) throw new Error(checkout.data?.error || 'No se recibió la liga de pago.');
      location.assign(checkout.data.checkout_url);
    } catch (error) {
      status.innerHTML = note(error.message || 'No se pudo iniciar el pago.', true);
      button.disabled = false;
    }
  }

  function enhance() {
    if (!isCommercial || returnedRequest) return;
    const selected = root.querySelector('.selected-service');
    if (selected && !root.querySelector('[data-openpay-product]')) selected.insertAdjacentHTML('afterend', productCard());
    const form = document.getElementById('request');
    if (!form || form.dataset.openpayReady) return;
    form.dataset.openpayReady = 'true';
    const privacy = form.querySelector('input[name="privacy_accepted"]')?.closest('.check');
    if (privacy && !form.querySelector('[data-openpay-invoice]')) privacy.insertAdjacentHTML('beforebegin', invoiceBlock());
    const invoice = document.getElementById('invoice_requested');
    if (invoice) invoice.addEventListener('change', () => {
      const fields = document.getElementById('fiscal-fields');
      fields.classList.toggle('hidden', !invoice.checked);
      fields.querySelectorAll('input,select').forEach(el => { if (el.name !== 'fiscal_email') el.required = invoice.checked; });
    });
    const button = document.getElementById('send');
    if (button) {
      button.textContent = `Generar documento · ${testMode ? '$1 MXN (prueba)' : '$365 MXN'}`;
      button.insertAdjacentHTML('afterend', `<p class="button-helper">Al continuar guardarás el expediente y pasarás a la pasarela segura de Openpay. Algunos pagos se procesarán con la pasarela de pagos de Openpay. ${testMode ? 'Prueba interna: solo la cuenta administradora puede usar $1 en sandbox. ' : ''}El PDF se genera únicamente después de que el pago sea confirmado.</p>`);
    }
    form.addEventListener('submit', commercialSubmit, true);
    if (!testMode) markAdmin(button);
  }

  // Owner/admin: el servidor exime el pago; aquí sólo se ajusta el texto.
  async function markAdmin(button) {
    try {
      const { data } = await db.auth.getUser(); const user = data?.user; if (!user || !button) return;
      const roles = await db.from('organization_members').select('role').eq('user_id', user.id).eq('status', 'active');
      if (!(roles.data || []).some(m => ['owner','admin'].includes(m.role))) return;
      button.textContent = 'Generar documento · Administrador (sin pago)';
      const helper = button.parentElement?.querySelector('.button-helper');
      if (helper) helper.textContent = 'Cuenta administradora: el documento se genera sin pasar por Openpay. La exención queda registrada.';
    } catch (_) { /* si falla, se muestra el flujo normal */ }
  }

  function statusView() {
    sessionStorage.removeItem('valoraia_pending_commercial_request');
    sessionStorage.removeItem('valoraia_pending_commercial_test');
    sessionStorage.removeItem('valoraia_pending_commercial_request_fingerprint');
    sessionStorage.removeItem('valoraia_pending_commercial_test_fingerprint');
    root.innerHTML = `<section class="selected-service commercial-selected"><div><span class="badge">Opinión de valor comercial</span><h1>Seguimiento de tu documento</h1><p>El PDF se genera únicamente después de que Openpay confirma el pago.</p></div></section><section class="card payment-status-card"><div id="payment-icon" class="status-icon">…</div><h2 id="payment-title">Estamos confirmando tu pago con Openpay</h2><p id="payment-sub" class="muted">Esto tarda unos segundos. No cierres esta página.</p><div id="payment-progress" class="progress-list"><div class="progress-item active">1. Confirmación de pago</div><div class="progress-item">2. Análisis y comparables</div><div class="progress-item">3. Generación del PDF</div><div class="progress-item">4. Envío por correo</div></div><div id="status-box"><div class="status">Preparando el seguimiento…</div></div><div class="actions"><a class="btn primary" href="solicitud.html?id=${encodeURIComponent(returnedRequest)}">Abrir mi expediente</a><a class="btn secondary" href="cuenta.html">Mis solicitudes</a><a class="btn secondary" href="index.html">Volver al inicio</a></div></section>`;
  }

  function header(kind, title, sub) {
    const icon = document.getElementById('payment-icon'), t = document.getElementById('payment-title'), p = document.getElementById('payment-sub');
    if (!icon || !t || !p) return;
    icon.className = 'status-icon ' + kind; icon.textContent = kind === 'ok' ? '✓' : kind === 'error' ? '✕' : '…';
    t.textContent = title; p.textContent = sub;
  }

  async function retryPayment(button) {
    button.disabled = true; button.textContent = 'Preparando una nueva liga de pago…';
    try {
      const checkout = await db.functions.invoke('openpay-create-checkout', { body: { request_id: returnedRequest, test_mode: testMode } });
      if (checkout.error) { const detail = await checkout.error.context?.json?.().catch(() => null); throw new Error(detail?.error || checkout.error.message); }
      if (checkout.data?.status === 'paid') { location.assign(`servicios.html?tipo=comercial&pago=regreso&solicitud=${encodeURIComponent(returnedRequest)}`); return; }
      if (!checkout.data?.checkout_url) throw new Error('No se recibió la liga de pago.');
      location.assign(checkout.data.checkout_url);
    } catch (error) {
      button.disabled = false; button.textContent = 'Intentar de nuevo';
      button.insertAdjacentHTML('afterend', note(error.message || 'No se pudo preparar el pago.', true));
    }
  }

  async function poll(attempt) {
    const box = document.getElementById('status-box'); if (!box) return;
    try {
      const response = await db.functions.invoke('commercial-request-status', { body: { request_id: returnedRequest, transaction_id: attempt < 3 ? transactionId : '' } });
      if (response.error) throw response.error;
      const state = response.data, items = [...document.querySelectorAll('.progress-item')];
      items.forEach(x => x.classList.remove('active','done'));
      if (state.payment_status === 'paid') { items[0].classList.add('done'); header('ok', 'Transacción exitosa', 'Recibimos tu pago. ¡Gracias por tu compra! Analizaremos la evidencia y te avisaremos por correo cuando tu documento esté listo.'); }
      else items[0].classList.add('active');
      if (['queued','generating'].includes(state.document_status)) {
        items[1].classList.add('done'); items[2].classList.add('active');
        const progress = state.total_pages ? ` Avance documental: ${Number(state.completed_pages || 0)} de ${Number(state.total_pages)} páginas${state.source_title ? ` · ${state.source_title}` : ''}.` : '';
        box.innerHTML = note('Pago confirmado. Estamos preparando tu opinión de valor comercial. Te avisaremos por correo cuando esté lista.' + progress);
        if(state.download_url) box.innerHTML += `<a class="btn primary" href="${esc(state.download_url)}" target="_blank" rel="noopener">Ver documento disponible</a>`;
      } else if (state.document_status === 'ready') {
        items[0].classList.add('done'); items[1].classList.add('done'); items[2].classList.add('done'); items[3].classList.add(state.document_emailed_at ? 'done' : 'active');
        box.innerHTML = `<div class="status ok"><strong>Tu documento está listo.</strong><br>${state.document_emailed_at ? 'También fue enviado al correo registrado.' : 'Puedes descargarlo ahora. También te lo enviaremos al correo registrado en unos minutos.'}</div>${state.outcome_reason ? `<p>${esc(state.outcome_reason)}</p>` : ''}${state.download_url ? `<a class="btn primary download-button" href="${esc(state.download_url)}">Descargar PDF</a>` : ''}${state.invoice_requested ? `<div class="invoice-result">Factura: ${esc(state.invoice_status === 'ready' ? 'emitida' : 'solicitada y pendiente de procesamiento fiscal')}${state.invoice_pdf_url ? ` · <a href="${esc(state.invoice_pdf_url)}">PDF</a>` : ''}${state.invoice_xml_url ? ` · <a href="${esc(state.invoice_xml_url)}">XML</a>` : ''}</div>` : ''}`;
        return;
      } else if (state.document_status === 'needs_review') {
        items[0].classList.add('done'); box.innerHTML = note(`El pago fue confirmado, pero la información requiere revisión antes de emitir una cifra confiable. ${state.review_reason || 'El expediente quedó en seguimiento.'} Te contactaremos por correo; si quieres adelantar, escribe a contacto@circulointernacionalveracruz.org.`); return;
      } else if (['failed','cancelled'].includes(state.payment_status)) {
        const [title, ...rest] = String(state.payment_error || 'Transacción fallida – Tu pago no pudo ser realizado, intenta de nuevo.').split(' – ');
        header('error', title, rest.join(' – ') || 'Tu pago no pudo ser realizado, intenta de nuevo.');
        box.innerHTML = '<button class="btn primary" id="retry-payment" type="button">Intentar de nuevo</button><p class="button-helper">No se hizo ningún cargo a tu tarjeta. Puedes intentar con la misma u otra tarjeta.</p>';
        document.getElementById('retry-payment').onclick = e => retryPayment(e.currentTarget);
        return;
      } else if (state.payment_status === 'refunded') {
        header('error', 'Pago devuelto', 'Este pago fue devuelto a tu tarjeta.'); box.innerHTML = ''; return;
      } else {
        header('wait', 'Pago pendiente de confirmación', 'Estamos esperando la confirmación de Openpay. Puedes mantener esta página abierta o regresar después con el mismo enlace.');
        box.innerHTML = note('Pago pendiente de confirmación.');
      }
    } catch (error) { box.innerHTML = note(error.message || 'No se pudo consultar el estado.', true); }
    if (attempt < 180) setTimeout(() => poll(attempt + 1), attempt < 60 ? 5000 : 20000);
  }

  if (returnedRequest && isCommercial) {
    statusView();
    const timer = setInterval(async () => {
      const { data } = await db.auth.getSession();
      if (data.session) { clearInterval(timer); statusView(); poll(0); }
    }, 250);
  } else {
    const observer = new MutationObserver(enhance);
    observer.observe(root, { childList: true, subtree: true });
    enhance();
  }
})();
